import crypto from 'node:crypto';
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import { KINDS } from '#lib/nav';
import type { EntryKind, LedgerData, Visibility, Webhook, WebhookDelivery, WebhookEvent } from '#lib/types';
import { changed, db, mutate } from './store';

// Campaign webhooks: event generation, safe delivery, retries and history.
//
// Events are emitted by the mutation services only after their change has been
// written (see entries.ts, properties.ts …). Emitting never throws: a broken
// webhook can't stop a save. Deliveries are queued in the ledger itself, so a
// restart picks up where it left off, and a small in-process worker sends them
// with a timeout and bounded backoff.
//
// Requests go out only over HTTPS, never follow redirects, and every address a
// hostname resolves to is checked at connect time, so a destination can't
// point at localhost, the LAN or cloud metadata (including by DNS rebinding).

export const WEBHOOK_EVENTS: { id: WebhookEvent; label: string; action: string }[] = [
	{ id: 'entry.created', label: 'Entry created', action: 'created' },
	{ id: 'entry.updated', label: 'Entry modified', action: 'updated' },
	{ id: 'entry.deleted', label: 'Entry deleted', action: 'deleted' },
	{ id: 'property.updated', label: 'Property modified', action: 'updated (properties)' },
	{ id: 'calendar.advanced', label: 'Calendar date advanced', action: 'advanced' },
	{ id: 'reminder.created', label: 'Reminder created', action: 'given a new reminder' },
	{ id: 'timeline.updated', label: 'Timeline modified', action: 'updated (timeline)' }
];

export const DEFAULT_TEMPLATE = '{name} was {action} by {who} in {campaign}.\n\nView entry: {url}';
export const RETRY_DELAYS_MS = [0, 30_000, 120_000, 600_000, 3_600_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length;
export const TIMEOUT_MS = 10_000;
const HISTORY_PER_HOOK = 50;

// ---------- destination checks ----------

function v4ToInt(ip: string): number {
	return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
}
const V4_BLOCKED: [string, number][] = [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10],
	['127.0.0.0', 8],
	['169.254.0.0', 16],
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.0.2.0', 24],
	['192.88.99.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['198.51.100.0', 24],
	['203.0.113.0', 24],
	['224.0.0.0', 4],
	['240.0.0.0', 4]
];

/** True for loopback, private, link-local, carrier-grade NAT, documentation, multicast and reserved addresses. */
export function isRestrictedAddress(ip: string): boolean {
	const kind = net.isIP(ip);
	if (kind === 4) {
		const n = v4ToInt(ip);
		return V4_BLOCKED.some(([base, bits]) => n >>> (32 - bits) === v4ToInt(base) >>> (32 - bits));
	}
	if (kind === 6) {
		const a = ip.toLowerCase().replace(/^\[|\]$/g, '');
		const mapped = /^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a) ?? /^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/.exec(a);
		if (mapped) return isRestrictedAddress(mapped[1]);
		const words = expand6(a);
		if (!words) return true;
		if (words.every((w) => w === 0)) return true; // ::
		if (words.slice(0, 7).every((w) => w === 0) && words[7] === 1) return true; // ::1
		if (words.slice(0, 5).every((w) => w === 0) && words[5] === 0xffff) return true; // other mapped forms
		if ((words[0] & 0xfe00) === 0xfc00) return true; // unique local
		if ((words[0] & 0xffc0) === 0xfe80) return true; // link-local
		if ((words[0] & 0xff00) === 0xff00) return true; // multicast
		if (words[0] === 0x2001 && words[1] === 0x0db8) return true; // documentation
		if (words[0] === 0x64 && words[1] === 0xff9b) return true; // NAT64 (non-dotted)
		return false;
	}
	return true;
}

function expand6(a: string): number[] | null {
	const [head, tail] = a.includes('::') ? a.split('::') : [a, null];
	const h = head ? head.split(':') : [];
	const t = tail ? tail.split(':') : [];
	const fill = tail === null ? 0 : 8 - h.length - t.length;
	if (fill < 0) return null;
	const parts = [...h, ...Array(fill).fill('0'), ...t];
	if (parts.length !== 8) return null;
	const words = parts.map((p) => parseInt(p || '0', 16));
	return words.some((w) => Number.isNaN(w) || w > 0xffff) ? null : words;
}

/** Plain-words reason a destination is refused, or null when it may be used. Checks the URL itself; addresses are checked again at connect time. */
export function validateDestination(raw: string): string | null {
	let u: URL;
	try {
		u = new URL(raw.trim());
	} catch {
		return 'Enter a full URL starting with https://.';
	}
	if (u.protocol !== 'https:') return 'Webhooks are sent only over HTTPS.';
	if (u.username || u.password) return 'Put credentials in the signing secret, not in the URL.';
	const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
	if (!host) return 'The URL needs a host name.';
	if (host === 'localhost' || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(host) || !host.includes('.') && !net.isIP(host)) return 'That address is on a local or internal network.';
	if (net.isIP(host) && isRestrictedAddress(host)) return 'That address is on a local or internal network.';
	if (raw.length > 2000) return 'That URL is too long.';
	return null;
}

// ---------- transport ----------

export interface TransportResult {
	status: number;
}
export type Transport = (url: string, body: string, headers: Record<string, string>, timeoutMs: number) => Promise<TransportResult>;

const safeLookup: net.LookupFunction = (hostname, options, callback) => {
	dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
		if (err) return callback(err, '', 0);
		const list = addresses as dns.LookupAddress[];
		const bad = list.find((a) => isRestrictedAddress(a.address));
		if (!list.length || bad) return callback(Object.assign(new Error('Destination resolves to a local or internal address.'), { code: 'EBLOCKED' }), '', 0);
		if ((options as { all?: boolean }).all) (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
		else callback(null, list[0].address, list[0].family);
	});
};

/** HTTPS POST with a timeout, no redirects, and the address check above. */
export const httpsTransport: Transport = (url, body, headers, timeoutMs) =>
	new Promise((resolve, reject) => {
		const reason = validateDestination(url);
		if (reason) return reject(new Error(reason));
		const req = https.request(url, { method: 'POST', headers: { ...headers, 'content-length': Buffer.byteLength(body) }, lookup: safeLookup, timeout: timeoutMs }, (res) => {
			let seen = 0;
			res.on('data', (c: Buffer) => {
				seen += c.length;
				if (seen > 65_536) res.destroy();
			});
			res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
			res.on('close', () => resolve({ status: res.statusCode ?? 0 }));
			res.on('error', () => resolve({ status: res.statusCode ?? 0 }));
		});
		req.on('timeout', () => req.destroy(new Error(`No response within ${timeoutMs / 1000} seconds.`)));
		req.on('error', reject);
		req.end(body);
	});

let transport: Transport = httpsTransport;
/** Tests only: replace the network. */
export function __setTransport(t: Transport | null) {
	transport = t ?? httpsTransport;
}

// ---------- events ----------

export interface WebhookEventInput {
	campaignId: string;
	event: WebhookEvent;
	actorId: string;
	subject: {
		/** 'entry', 'property', 'reminder', 'calendar', 'timeline' */
		type: string;
		id: string;
		name: string;
		kind: EntryKind | null;
		/** path inside the app, e.g. /c/slug/e/id */
		path: string;
		/** most restrictive visibility of everything the event describes */
		visibility: Visibility;
		tags: string[];
	};
	details?: Record<string, string | number | boolean | null>;
}

function siteOrigin(): string {
	return (process.env.ORIGIN ?? process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, '');
}

export function matches(hook: Webhook, ev: WebhookEventInput): boolean {
	if (!hook.enabled || hook.campaignId !== ev.campaignId || !hook.events.includes(ev.event)) return false;
	if (hook.entryKinds.length && (!ev.subject.kind || !hook.entryKinds.includes(ev.subject.kind))) return false;
	if (hook.tags.length) {
		const tags = new Set(ev.subject.tags.map((t) => t.toLocaleLowerCase()));
		if (!hook.tags.some((t) => tags.has(t.toLocaleLowerCase()))) return false;
	}
	// GM-only material leaves the server only when a GM switched it on for this hook
	if (ev.subject.visibility === 'gm' && !hook.includePrivate) return false;
	return true;
}

export function renderTemplate(template: string, vars: Record<string, string>): string {
	return template.replace(/\{(name|url|who|action|type|campaign|timestamp)\}/g, (_, k: string) => vars[k] ?? '').slice(0, 1900);
}

export function buildBody(data: LedgerData, hook: Webhook, ev: WebhookEventInput, deliveryId: string, timestamp: string): string {
	const campaign = data.campaigns.find((c) => c.id === ev.campaignId);
	const who = data.users.find((u) => u.id === ev.actorId)?.name ?? 'Someone';
	const url = siteOrigin() + ev.subject.path;
	const type = ev.subject.kind ? KINDS[ev.subject.kind].singular : ev.subject.type;
	if (hook.type === 'message') {
		const action = WEBHOOK_EVENTS.find((e) => e.id === ev.event)?.action ?? ev.event;
		const content =
			ev.subject.type === 'test'
				? `Test from Campaign Ledger (${campaign?.name ?? 'campaign'}), sent by ${who}. This webhook is set up correctly.`
				: renderTemplate(hook.template || DEFAULT_TEMPLATE, { name: ev.subject.name, url, who, action, type, campaign: campaign?.name ?? '', timestamp });
		// Discord reads `content`, Slack and most chat tools read `text`.
		return JSON.stringify({ content, text: content, username: 'Campaign Ledger' });
	}
	return JSON.stringify({
		id: deliveryId,
		event: ev.event,
		timestamp,
		campaign: campaign ? { id: campaign.id, slug: campaign.slug, name: campaign.name } : null,
		actor: { id: ev.actorId, name: who },
		subject: { type: ev.subject.type, id: ev.subject.id, name: ev.subject.name, kind: ev.subject.kind, url, visibility: ev.subject.visibility, tags: ev.subject.tags },
		details: ev.details ?? {}
	});
}

function newDeliveryId(): string {
	return crypto.randomUUID();
}

function queue(d: LedgerData, hook: Webhook, delivery: WebhookDelivery) {
	d.webhookDeliveries.push(delivery);
	changed('webhookDeliveries', delivery);
	// keep history bounded: drop the oldest finished deliveries of this hook
	const mine = d.webhookDeliveries.filter((x) => x.webhookId === hook.id);
	if (mine.length > HISTORY_PER_HOOK) {
		const drop = new Set(mine.filter((x) => x.state !== 'pending').slice(0, mine.length - HISTORY_PER_HOOK).map((x) => x.id));
		d.webhookDeliveries = d.webhookDeliveries.filter((x) => !drop.has(x.id));
	}
}

/**
 * Queue deliveries for an event that has already been saved. Never throws.
 * Returns the number of deliveries queued.
 */
export function emit(ev: WebhookEventInput, now = new Date()): number {
	try {
		const data = db();
		const hooks = (data.webhooks ?? []).filter((h) => matches(h, ev));
		if (!hooks.length) return 0;
		const timestamp = now.toISOString();
		mutate((d) => {
			for (const hook of hooks) {
				const id = newDeliveryId();
				queue(d, hook, { id, webhookId: hook.id, campaignId: hook.campaignId, event: ev.event, subject: ev.subject.name, body: buildBody(d, hook, ev, id, timestamp), state: 'pending', attempts: [], nextAttemptAt: timestamp, createdAt: timestamp });
			}
		}, { tracked: 'queue webhook' });
		kick();
		return hooks.length;
	} catch (e) {
		console.error('[webhooks] could not queue an event', e);
		return 0;
	}
}

// ---------- delivery ----------

export function sign(secret: string, timestamp: string, body: string): string {
	return 'sha256=' + crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

const inFlight = new Set<string>();

/** Send one delivery attempt and record the outcome. */
export async function attempt(deliveryId: string, now = () => new Date()): Promise<WebhookDelivery | null> {
	const data = db();
	const delivery = data.webhookDeliveries.find((x) => x.id === deliveryId);
	const hook = delivery && data.webhooks.find((h) => h.id === delivery.webhookId);
	if (!delivery || !hook || inFlight.has(deliveryId)) return delivery ?? null;
	inFlight.add(deliveryId);
	const started = Date.now();
	const ts = String(Math.floor(now().getTime() / 1000));
	let status: number | null = null;
	let error: string | null = null;
	try {
		const res = await transport(hook.url, delivery.body, {
			'content-type': 'application/json',
			'user-agent': 'CampaignLedger-Webhooks/1',
			'x-ledger-event': delivery.event,
			'x-ledger-delivery': delivery.id,
			'x-ledger-timestamp': ts,
			...(hook.secret ? { 'x-ledger-signature': sign(hook.secret, ts, delivery.body) } : {})
		}, TIMEOUT_MS);
		status = res.status;
		if (status < 200 || status >= 300) error = status >= 300 && status < 400 ? `Redirects are not followed (HTTP ${status}).` : `The destination answered HTTP ${status}.`;
	} catch (e) {
		error = e instanceof Error ? e.message : String(e);
	} finally {
		inFlight.delete(deliveryId);
	}
	const at = now();
	let result: WebhookDelivery | null = null;
	try {
		mutate((d) => {
			const x = d.webhookDeliveries.find((y) => y.id === deliveryId);
			const h = d.webhooks.find((y) => y.id === hook.id);
			if (!x) return;
			x.attempts.push({ at: at.toISOString(), status, error, ms: Date.now() - started });
			const ok = !error;
			// 4xx other than 408/429 won't get better by retrying
			const permanent = status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429;
			if (ok) {
				x.state = 'success';
				x.nextAttemptAt = null;
			} else if (permanent || x.attempts.length >= MAX_ATTEMPTS || x.event === 'webhook.test') {
				x.state = 'failed';
				x.nextAttemptAt = null;
			} else {
				x.state = 'pending';
				x.nextAttemptAt = new Date(at.getTime() + RETRY_DELAYS_MS[x.attempts.length]).toISOString();
			}
			if (h) {
				h.lastDeliveryAt = at.toISOString();
				h.lastStatus = ok ? `${status}` : `${status ?? 'error'}: ${error}`.slice(0, 200);
			}
			result = structuredClone(x);
		});
	} catch (e) {
		console.error('[webhooks] could not record a delivery', e);
	}
	return result;
}

/** Attempt every delivery that is due. Used by the worker and by tests. */
export async function processDue(now = new Date()): Promise<number> {
	const due = (db().webhookDeliveries ?? []).filter((x) => x.state === 'pending' && x.nextAttemptAt && x.nextAttemptAt <= now.toISOString());
	await Promise.all(due.map((x) => attempt(x.id)));
	return due.length;
}

/** Put a failed delivery back in the queue for an immediate retry. */
export function retry(deliveryId: string): boolean {
	return mutate((d) => {
		const x = d.webhookDeliveries.find((y) => y.id === deliveryId);
		if (!x || x.state === 'success') return false;
		x.state = 'pending';
		x.nextAttemptAt = new Date().toISOString();
		return true;
	});
}

/** Send a test message right away and wait for the result. */
export async function sendTest(hookId: string, actorId: string): Promise<WebhookDelivery | null> {
	const data = db();
	const hook = data.webhooks.find((h) => h.id === hookId);
	if (!hook) return null;
	const campaign = data.campaigns.find((c) => c.id === hook.campaignId)!;
	const id = newDeliveryId();
	const timestamp = new Date().toISOString();
	const ev: WebhookEventInput = {
		campaignId: hook.campaignId,
		event: 'entry.updated',
		actorId,
		subject: { type: 'test', id: 'test', name: 'Test message', kind: null, path: `/c/${campaign.slug}`, visibility: 'members', tags: [] }
	};
	mutate((d) => queue(d, hook, { id, webhookId: hook.id, campaignId: hook.campaignId, event: 'webhook.test', subject: 'Test message', body: buildBody(d, hook, ev, id, timestamp), state: 'pending', attempts: [], nextAttemptAt: null, createdAt: timestamp }));
	return attempt(id);
}

// ---------- worker ----------

let timer: ReturnType<typeof setInterval> | null = null;
let kickTimer: ReturnType<typeof setTimeout> | null = null;

function kick() {
	if (!timer || kickTimer) return;
	kickTimer = setTimeout(() => {
		kickTimer = null;
		processDue().catch((e) => console.error('[webhooks]', e));
	}, 50);
}

/** Start the background sender once per process. Pending deliveries from before a restart are picked up on the first tick. */
export function startWebhookWorker(intervalMs = 5000) {
	if (timer) return;
	timer = setInterval(() => processDue().catch((e) => console.error('[webhooks]', e)), intervalMs);
	timer.unref?.();
	kick();
}

export function stopWebhookWorker() {
	if (timer) clearInterval(timer);
	timer = null;
}

// ---------- configuration ----------

export function newSecret(): string {
	return crypto.randomBytes(24).toString('base64url');
}

/** What the settings page may show about a hook: never the secret itself. */
export function publicHook(h: Webhook) {
	const { secret, ...rest } = h;
	return { ...rest, secretHint: secret ? `••••${secret.slice(-4)}` : null };
}

export type WebhookInput = Pick<Webhook, 'name' | 'description' | 'url' | 'enabled' | 'events' | 'entryKinds' | 'tags' | 'type' | 'template' | 'includePrivate'>;

/** Read and validate the webhook editor form. */
export function readWebhookForm(form: FormData): WebhookInput | { error: string } {
	const s = (k: string) => String(form.get(k) ?? '').trim();
	const name = s('name').replace(/\s+/g, ' ');
	if (!name) return { error: 'Give the webhook a name.' };
	if (name.length > 80) return { error: 'Keep the name under 80 characters.' };
	const url = s('url');
	const bad = validateDestination(url);
	if (bad) return { error: bad };
	const events = form.getAll('events').map(String).filter((e): e is WebhookEvent => WEBHOOK_EVENTS.some((w) => w.id === e));
	if (!events.length) return { error: 'Pick at least one event to send.' };
	const entryKinds = form.getAll('entryKinds').map(String).filter((k): k is EntryKind => k in KINDS);
	const tags = [...new Set(s('tags').split(',').map((t) => t.trim().toLocaleLowerCase()).filter(Boolean))].slice(0, 20);
	const type = s('type') === 'payload' ? 'payload' : 'message';
	const template = s('template') || DEFAULT_TEMPLATE;
	if (template.length > 2000) return { error: 'Keep the message template under 2,000 characters.' };
	return { name, description: s('description').slice(0, 300), url, enabled: form.get('enabled') === 'on', events, entryKinds, tags, type, template, includePrivate: form.get('includePrivate') === 'on' };
}

/** Create (returns the new secret, shown once) or update a webhook. */
export function saveWebhook(campaignId: string, id: string | null, input: WebhookInput): { id: string; secret: string | null } | null {
	const now = new Date().toISOString();
	return mutate((d) => {
		if (id) {
			const h = d.webhooks.find((x) => x.id === id && x.campaignId === campaignId);
			if (!h) return null;
			Object.assign(h, input, { updatedAt: now });
			return { id: h.id, secret: null };
		}
		const secret = newSecret();
		const h: Webhook = { id: `wh-${crypto.randomBytes(6).toString('hex')}`, campaignId, ...input, secret, lastDeliveryAt: null, lastStatus: null, createdAt: now, updatedAt: now };
		d.webhooks.push(h);
		return { id: h.id, secret };
	});
}

export function rotateSecret(campaignId: string, id: string): string | null {
	return mutate((d) => {
		const h = d.webhooks.find((x) => x.id === id && x.campaignId === campaignId);
		if (!h) return null;
		h.secret = newSecret();
		h.updatedAt = new Date().toISOString();
		return h.secret;
	});
}

/** Delete a webhook and its queued and past deliveries. */
export function deleteWebhook(campaignId: string, id: string): boolean {
	return mutate((d) => {
		const before = d.webhooks.length;
		d.webhooks = d.webhooks.filter((x) => !(x.id === id && x.campaignId === campaignId));
		if (d.webhooks.length === before) return false;
		d.webhookDeliveries = d.webhookDeliveries.filter((x) => x.webhookId !== id);
		return true;
	});
}

/** Recent deliveries for the settings page, newest first; bodies are trimmed for display. */
export function deliveryHistory(data: LedgerData, campaignId: string, limit = 40) {
	return data.webhookDeliveries
		.filter((x) => x.campaignId === campaignId)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.slice(0, limit)
		.map((x) => ({ ...x, body: x.body.length > 1500 ? `${x.body.slice(0, 1500)}…` : x.body }));
}

import type { ParseLimits, ParseOptions, ParseResult } from './parse';
import type { Analysis } from './analyze';
import type { ImportContext } from './schema';
import type { Decision, DraftRecord, ImportOptions } from './records';
import type { FinalRecord } from './finalize';

// The page's side of the import Web Worker. Without worker support (or in
// tests) the same functions run on the main thread. Only the newest analysis
// is delivered: older answers are dropped, so fast typing never shows stale
// counts.

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: (f: number) => void };

export class ImportWorker {
	private w: Worker | null = null;
	private seq = 0;
	private pending = new Map<number, Pending>();
	private latestAnalysis = 0;
	private ctx: ImportContext | null = null;

	constructor() {
		this.start();
	}

	private start() {
		try {
			this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
			this.w.onmessage = (ev: MessageEvent<{ seq: number; type: string; value?: number; result?: unknown; message?: string }>) => {
				const m = ev.data;
				const p = this.pending.get(m.seq);
				if (!p) return;
				if (m.type === 'progress') return p.onProgress?.(m.value ?? 0);
				this.pending.delete(m.seq);
				if (m.type === 'error') p.reject(new Error(m.message));
				else p.resolve(m.result);
			};
			this.w.onerror = (e) => {
				for (const p of this.pending.values()) p.reject(new Error(e.message || 'The import worker stopped.'));
				this.pending.clear();
			};
			if (this.ctx) this.call({ type: 'context', ctx: this.ctx });
		} catch {
			this.w = null;
		}
	}

	private call<T>(msg: Record<string, unknown>, onProgress?: (f: number) => void, transfer: Transferable[] = []): Promise<T> {
		const seq = ++this.seq;
		return new Promise<T>((resolve, reject) => {
			this.pending.set(seq, { resolve: resolve as (v: unknown) => void, reject, onProgress });
			this.w!.postMessage({ ...msg, seq }, transfer);
		});
	}

	async parse(file: File, options: ParseOptions, limits: ParseLimits, onProgress?: (f: number) => void): Promise<ParseResult> {
		const bytes = await file.arrayBuffer();
		if (!this.w) {
			const { parseFile } = await import('./parse');
			return parseFile(new Uint8Array(bytes), file.name, options, limits, onProgress);
		}
		return this.call<ParseResult>({ type: 'parse', bytes, fileName: file.name, options, limits }, onProgress, [bytes]);
	}

	/** Stop whatever the worker is doing (a long parse) and start a fresh one. */
	cancel() {
		if (!this.w) return;
		this.w.terminate();
		for (const p of this.pending.values()) p.reject(new Error('Cancelled'));
		this.pending.clear();
		this.start();
	}

	async setContext(ctx: ImportContext) {
		this.ctx = ctx;
		if (this.w) await this.call({ type: 'context', ctx });
	}

	/** The analysis of these records, or null when a newer request overtook this one. */
	async analyze(destKey: string, options: ImportOptions, records: DraftRecord[], decisions: Record<string, Decision>): Promise<Analysis | null> {
		const mine = ++this.latestAnalysis;
		let result: Analysis;
		if (!this.w) {
			const { analyze } = await import('./analyze');
			result = analyze(this.ctx!, destKey, options, records, decisions);
		} else result = await this.call<Analysis>({ type: 'analyze', destKey, options: $plain(options), records, decisions: $plain(decisions) });
		return mine === this.latestAnalysis ? result : null;
	}

	async preview(destKey: string, options: ImportOptions, records: DraftRecord[], decisions: Record<string, Decision>, rid: string): Promise<FinalRecord | { action: string } | null> {
		if (!this.w) {
			const { previewRecord } = await import('./analyze');
			return previewRecord(this.ctx!, destKey, options, records, decisions, rid);
		}
		return this.call({ type: 'preview', destKey, options: $plain(options), records, decisions: $plain(decisions), rid });
	}

	terminate() {
		this.w?.terminate();
		this.w = null;
	}
}

/** Svelte state proxies can't be posted to a worker: send plain copies. */
function $plain<T>(v: T): T {
	return JSON.parse(JSON.stringify(v)) as T;
}

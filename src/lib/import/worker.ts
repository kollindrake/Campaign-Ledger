/// <reference lib="webworker" />
import { parseFile, ImportParseError, type ParseLimits, type ParseOptions } from './parse';
import { analyze, previewRecord } from './analyze';
import type { ImportContext } from './schema';
import type { Decision, DraftRecord, ImportOptions } from './records';

// The import Web Worker: reading files (with progress) and analysing the
// records run here, off the page's main thread, so large files never freeze
// the interface. Messages carry a sequence number; the page ignores answers
// to questions it no longer cares about.

export type WorkerRequest =
	| { seq: number; type: 'parse'; bytes: ArrayBuffer; fileName: string; options: ParseOptions; limits: ParseLimits }
	| { seq: number; type: 'context'; ctx: ImportContext }
	| { seq: number; type: 'analyze'; destKey: string; options: ImportOptions; records: DraftRecord[]; decisions: Record<string, Decision> }
	| { seq: number; type: 'preview'; destKey: string; options: ImportOptions; records: DraftRecord[]; decisions: Record<string, Decision>; rid: string };

let ctx: ImportContext | null = null;

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
	const m = ev.data;
	try {
		switch (m.type) {
			case 'parse': {
				const result = await parseFile(new Uint8Array(m.bytes), m.fileName, m.options, m.limits, (f) => post({ seq: m.seq, type: 'progress', value: f }));
				post({ seq: m.seq, type: 'parsed', result });
				break;
			}
			case 'context':
				ctx = m.ctx;
				post({ seq: m.seq, type: 'ok' });
				break;
			case 'analyze':
				if (!ctx) throw new Error('No context');
				post({ seq: m.seq, type: 'analysis', result: analyze(ctx, m.destKey, m.options, m.records, m.decisions) });
				break;
			case 'preview':
				if (!ctx) throw new Error('No context');
				post({ seq: m.seq, type: 'preview', result: previewRecord(ctx, m.destKey, m.options, m.records, m.decisions, m.rid) });
				break;
		}
	} catch (e) {
		post({ seq: m.seq, type: 'error', message: e instanceof ImportParseError ? e.message : `Something went wrong: ${(e as Error).message}` });
	}
};

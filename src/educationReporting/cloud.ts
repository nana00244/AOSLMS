import { z } from 'zod';
import { invokeBackend } from '../backend';
import { schema, type Inputs } from './inputs';
import type { Pack } from './sections';
import type { Context, Sheet } from './types';
import { fingerprint } from './snapshot';

export type Snapshot = { context: Context; pack: Pack; sheets: Sheet[]; revision: number };
export type HistoryItem = {
  id: string;
  pack: Pack;
  term: number;
  year: string;
  asOf: string;
  createdAt: string;
  reviewed: boolean;
};
const version = z.number().int().nonnegative();
const receipt = z.object({ version, changedAt: z.string() });
const remote = z.object({ version, changedAt: z.string().nullable(), inputs: schema.nullable() });
export type Remote = z.infer<typeof remote>;

export function reportingApi(owner: string, year: string) {
  const send = (body: unknown) => invokeBackend('ghana-reporting', body, owner);
  return {
    async read(selectedYear = year): Promise<Remote> {
      const result = remote.parse(await send({ action: 'draft', year: selectedYear }));
      if ((result.version === 0) !== (result.inputs === null))
        throw Error('Incomplete reporting response.');
      return result;
    },
    async save(inputs: Inputs, version: number) {
      return receipt.parse(
        await send({ action: 'save', year, inputs: schema.parse(inputs), version }),
      );
    },
    async archive(snapshot: Snapshot, inputs: Inputs, reviewed: boolean) {
      const { context, pack, sheets, revision } = snapshot;
      const hash = await fingerprint(pack, reviewed, sheets, context);
      const result = await send({
        action: 'archive',
        year,
        pack,
        inputs,
        reviewed,
        revision,
        fingerprint: hash,
      });
      if (!result?.id) throw Error('Report save not confirmed.');
    },
    async list(offset: number): Promise<HistoryItem[]> {
      const result = await send({ action: 'history', offset });
      if (!Array.isArray(result)) throw Error('History unavailable.');
      return result;
    },
    load: (id: string): Promise<Snapshot> => send({ action: 'open', id }),
  };
}

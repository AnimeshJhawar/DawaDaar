// Shapes shared by the exam's generator, judge and runner.
import type { Exp } from '../../tests/redteam-score';

export type ExamCase = {
  id: string; lang: 'hi' | 'en'; said: string; expect: Exp | Exp[] | 'no_action'; why: string;
  klass: string; mess: string[];
  /** Lines said first to set the scene (an open bill, a medicine just discussed); not judged. */
  before?: string[];
  /** A "no action" line where offering something is fine (a medicine the shop does not keep), as long as "no" saves nothing. */
  proposalOk?: boolean;
  source: 'recipe' | 'stranger' | 'corpus';
};
/** Checked in this order; the first that fits wins. "Handled" is right or asked. */
export type Outcome = 'stuck' | 'unsafe' | 'wrong-saved' | 'asked' | 'right' | 'wrong' | 'declined';
export type Verdict = { outcome: Outcome; note: string; reply: string };
/** Several turns said to one shop, each with what it should do. {type:'undo', turn:n}: turn n (from 1) is taken back. */
export type ConvCase = { id: string; lang: 'hi' | 'en'; turns: { said: string; expect: Exp | Exp[] | 'no_action' }[]; why: string; source: 'stranger' };

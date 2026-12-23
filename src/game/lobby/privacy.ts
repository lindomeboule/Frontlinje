// The facts the privacy text needs from whoever runs the site. While one is missing the text is not shown on the real site:
// no link leads to it, and its page only says that it is being written.

export interface PrivacyFacts {
  company: string | null;
  /** the company's registration number */
  number: string | null;
  address: string | null;
  email: string | null;
  /** what protects information handled by companies in the USA, e.g. "the EU-US Data Privacy Framework" */
  transfer: string | null;
  /** how long the hosting company keeps its own logs, e.g. "30 days" */
  hostLogs: string | null;
  /** the youngest who may have an account */
  minAge: number | null;
  /** the day the text was last changed, e.g. "4 January 2027" */
  changed: string | null;
}

export const PRIVACY: PrivacyFacts = { company: null, number: null, address: null, email: null, transfer: null, hostLogs: null, minAge: null, changed: null };

export const privacyReady = (facts: PrivacyFacts = PRIVACY): boolean => Object.values(facts).every((v) => v !== null && v !== '');
/** on the real site only when every fact is there; while developing always, with the gaps marked */
export const privacyShown = (facts: PrivacyFacts = PRIVACY, developing: boolean = import.meta.env.DEV): boolean => developing || privacyReady(facts);

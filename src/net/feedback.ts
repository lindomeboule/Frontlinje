import type { Feedback, StoredFeedback } from '../match/feedback';
import { call } from './api';

const post = <T>(path: string, body: object): Promise<T> => call<T>(`/api/feedback${path}`, { method: 'POST', body });
export const sendFeedback = (f: Feedback): Promise<unknown> => post('', f);
/** the owner's: the password is only ever sent in the body of a request */
export const readFeedback = async (key: string): Promise<StoredFeedback[]> => (await post<{ messages: StoredFeedback[] }>('/read', { key })).messages;
export const removeFeedback = (key: string, id: number): Promise<unknown> => post('/remove', { key, id });

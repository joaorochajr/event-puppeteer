import type { ContentFinding, ContentReviewer, ReviewContent } from '../index.ts';
import { err, ok, type Result } from '../../utils/result.ts';

/**
 * Test double: answers with whatever the test set, and records what it was asked to review.
 * Starts approving everything, so tests that don't care about the AI review need no setup.
 * Never wired in production.
 */
export class InMemoryContentReviewer implements ContentReviewer {
  /** The finding the next reviews answer with. */
  finding: ContentFinding = { flagged: false, categories: [] };
  /** When set, reviews fail with it instead of answering `finding`. */
  failure: string | null = null;
  /** Every review asked for, in order. */
  reviewed: Array<{ content: ReviewContent; banner: Uint8Array<ArrayBuffer> | undefined }> = [];

  async review(content: ReviewContent, banner?: Uint8Array<ArrayBuffer>): Promise<Result<ContentFinding, string>> {
    this.reviewed.push({ content, banner });
    return this.failure !== null ? err(this.failure) : ok(this.finding);
  }
}

// The library backend for where the tool runs: the Claude artifact's own storage,
// or, on the website, the GitHub repository.
import { artifactBackend, inClaude } from './artifact';
import { githubBackend } from './github';

export type { Backend, LibEntry, LibraryAccess } from './common';
export const library = inClaude() ? artifactBackend : githubBackend;

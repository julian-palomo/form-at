type BuildEnv = { CF_PAGES_COMMIT_SHA?: string; GITHUB_SHA?: string };

/**
 * The build a listen report says it came from: the first 7 characters of the
 * commit being built, as Cloudflare Pages names it or, failing that, as GitHub
 * Actions does; `dev` anywhere else. A blank value counts as not set.
 */
export function appVersionFrom(env: BuildEnv): string {
  const commit = [env.CF_PAGES_COMMIT_SHA, env.GITHUB_SHA].find((value) => value?.trim());
  return commit ? commit.trim().slice(0, 7) : "dev";
}

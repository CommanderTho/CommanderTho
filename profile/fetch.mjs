#!/usr/bin/env node
/**
 * Fetch public GitHub profile data with the GraphQL API and save it to
 * profile/data/github.json. Without GITHUB_TOKEN this exits 0 and render
 * falls back to clearly labelled sample data.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeFetchedData } from './lib/data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const config = JSON.parse(await fs.readFile(path.join(here, 'config.json'), 'utf8'));
const outputPath = path.join(here, 'data', 'github.json');

const token = (process.env.GITHUB_TOKEN ?? '').trim();
if (!token) {
  console.log('GITHUB_TOKEN is not set. Skipping fetch; render will use labelled sample data.');
  process.exit(0);
}

const endpoint = process.env.GITHUB_GRAPHQL_URL || 'https://api.github.com/graphql';
const login = config.username;

const query = `
  query ProfileData($login: String!, $cursor: String) {
    user(login: $login) {
      login
      followers {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              weekday
              contributionCount
            }
          }
        }
      }
      repositories(
        first: 100
        after: $cursor
        ownerAffiliations: [OWNER]
        privacy: PUBLIC
        isFork: false
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          nameWithOwner
          stargazerCount
          languages(first: 25, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
              }
            }
          }
        }
      }
    }
  }
`;

async function requestOnce(cursor) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'CommanderTho-profile-cards',
      },
      body: JSON.stringify({ query, variables: { login, cursor } }),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    throw new Error(`GitHub GraphQL request failed: ${error.message}`);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const messages = payload?.errors?.map((e) => e.message).join('; ') || response.statusText;
    throw new Error(`GitHub GraphQL returned ${response.status}: ${messages}`);
  }
  if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
    throw new Error(`GitHub GraphQL error: ${payload.errors.map((e) => e.message).join('; ')}`);
  }
  if (!payload?.data?.user) throw new Error(`GitHub user "${login}" was not found or is not public`);
  return payload.data.user;
}

function isRetryable(error) {
  const message = String(error?.message ?? '');
  return message.startsWith('GitHub GraphQL request failed')
    || /returned (?:429|5\d\d)\b/.test(message)
    || message.includes('timed out');
}

/** Retry transient network / 5xx / 429 failures a few times before giving up. */
async function request(cursor) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await requestOnce(cursor);
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === 3) break;
      const waitMs = attempt * 1500;
      console.warn(`${error.message} - retrying in ${waitMs / 1000}s (attempt ${attempt + 1}/3)`);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

const user = await request(null);
const firstPage = user.repositories;
const repos = [...(firstPage.nodes ?? [])];
let pageInfo = firstPage.pageInfo;
let pages = 1;

while (pageInfo?.hasNextPage) {
  if (pages >= 20) throw new Error('Repository pagination exceeded 20 pages');
  const next = await request(pageInfo.endCursor);
  repos.push(...(next.repositories.nodes ?? []));
  pageInfo = next.repositories.pageInfo;
  pages += 1;
}

const languageBytes = new Map();
let stars = 0;
for (const repo of repos) {
  stars += Number(repo.stargazerCount) || 0;
  for (const edge of repo.languages?.edges ?? []) {
    const name = edge?.node?.name;
    const size = Number(edge?.size) || 0;
    if (name && size > 0) languageBytes.set(name, (languageBytes.get(name) ?? 0) + size);
  }
}

const contributions = user.contributionsCollection;
const calendar = {
  totalContributions: contributions.contributionCalendar.totalContributions,
  weeks: contributions.contributionCalendar.weeks.map((week) => ({
    days: week.contributionDays.map((day) => ({
      date: day.date,
      count: day.contributionCount,
      weekday: day.weekday,
    })),
  })),
};

const now = new Date();
const data = normalizeFetchedData(
  {
    fetchedAt: now.toISOString(),
    source: 'github-graphql',
    login: user.login,
    stats: {
      commits: contributions.totalCommitContributions,
      pullRequests: contributions.totalPullRequestContributions,
      issues: contributions.totalIssueContributions,
      stars,
      repos: firstPage.totalCount,
      followers: user.followers.totalCount,
    },
    languages: [...languageBytes.entries()].map(([name, bytes]) => ({ name, bytes })),
    calendar,
  },
  login,
);

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
console.log(
  `Saved GitHub data for ${data.login}: ${data.stats.repos} repos, ${data.stats.commits} commits, ` +
    `${data.calendar.totalContributions} contributions, ${data.languages.length} languages -> ${path.relative(root, outputPath)}`,
);

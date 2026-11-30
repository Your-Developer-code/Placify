import { GoogleGenAI } from '@google/genai';
import {
  PRACTICE_LEVEL_LABELS,
  TARGET_ROLE_LABELS,
  type PracticeLevel,
  type ProposedMilestoneResourceDraft,
  type TargetRole,
} from '../../contracts/index.ts';
import { logger } from '../logger.ts';

export interface CuratedVideoEntry {
  keywords: readonly string[];
  roles?: readonly TargetRole[];
  title: string;
  channelName: string;
  url: string;
  resourceType: 'youtube_course' | 'youtube_channel';
  reviewHighlight: string;
  levelPreference?: PracticeLevel;
}

export const CURATED_YOUTUBE_COURSES: readonly CuratedVideoEntry[] = [
  {
    keywords: ['dsa', 'data structures', 'algorithms', 'problem solving', 'leetcode', 'dsa & problem solving'],
    title: 'Blind 75 & NeetCode 150 Pattern Explanations',
    channelName: 'NeetCode',
    url: 'https://www.youtube.com/playlist?list=PLot-Xpze53ldVwtstag2TL4HQhAnC8ATf',
    resourceType: 'youtube_course',
    reviewHighlight: 'Top community reviews for concise pattern breakdowns and complexity intuition.',
    levelPreference: 'intermediate',
  },
  {
    keywords: ['dsa', 'data structures', 'algorithms', 'problem solving'],
    title: 'A2Z DSA Complete Placement Course',
    channelName: 'take U forward (Striver)',
    url: 'https://www.youtube.com/playlist?list=PLgUwDviBIf0oF6QL8m22w1hIDC1vJ_BHz',
    resourceType: 'youtube_course',
    reviewHighlight: 'Widely praised by campus placement candidates for recursion, trees, DP, and graphs.',
    levelPreference: 'beginner',
  },
  {
    keywords: ['algorithms', 'data structures', 'dsa'],
    title: 'Algorithms & Asymptotic Analysis Lectures',
    channelName: 'Abdul Bari',
    url: 'https://www.youtube.com/playlist?list=PLDN4rrl48XKpZkf03iYFl-O29szjTrs_O',
    resourceType: 'youtube_course',
    reviewHighlight: 'Classic top-rated university lectures on recurrence relations, greedy, and DP.',
    levelPreference: 'beginner',
  },
  {
    keywords: ['system design', 'distributed systems', 'scalability', 'architecture'],
    title: 'System Design Interview & Scaling Deep Dives',
    channelName: 'ByteByteGo',
    url: 'https://www.youtube.com/@ByteByteGo',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Highly reviewed for visual breakdowns of real distributed architecture tradeoffs.',
    levelPreference: 'interview_ready',
  },
  {
    keywords: ['system design', 'distributed systems'],
    title: 'System Design Campus Interview Playlist',
    channelName: 'Gaurav Sen',
    url: 'https://www.youtube.com/playlist?list=PLMCXHnjXnTnvo6alSjVkgxV-VH6EPyvoX',
    resourceType: 'youtube_course',
    reviewHighlight: 'Acclaimed for practical caching, sharding, load-balancing, and messaging lessons.',
    levelPreference: 'intermediate',
  },
  {
    keywords: ['typescript', 'javascript'],
    title: 'Total TypeScript Practical Type Mastery',
    channelName: 'Matt Pocock',
    url: 'https://www.youtube.com/@mattpocockuk',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Consistently praised for crisp real-world TypeScript narrowing, generics, and patterns.',
  },
  {
    keywords: ['react', 'frontend', 'next.js'],
    title: 'React & Modern Frontend Mastery Playlist',
    channelName: 'Codevolution',
    url: 'https://www.youtube.com/@Codevolution',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Top student reviews for clear hooks, state architecture, and testing walkthroughs.',
  },
  {
    keywords: ['node.js', 'express', 'rest', 'backend', 'full-stack'],
    title: 'Production Node.js & Backend Project Series',
    channelName: 'Piyush Garg',
    url: 'https://www.youtube.com/@piyushgargdev',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Strong placement reviews for end-to-end REST APIs, caching, and scalable Node services.',
  },
  {
    keywords: ['react', 'node.js', 'javascript', 'full-stack'],
    title: 'Chai aur Code Full-Stack Engineering',
    channelName: 'Chai aur Code (Hitesh Choudhary)',
    url: 'https://www.youtube.com/@chaiaurcode',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Loved by engineering cohorts for practical full-stack build-from-scratch tutorials.',
  },
  {
    keywords: ['postgresql', 'sql', 'dbms', 'database'],
    title: 'Database Internals, Indexing & Isolation Levels',
    channelName: 'Hussein Nasser',
    url: 'https://www.youtube.com/@hnasr',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Acclaimed by backend engineers for PostgreSQL B-tree, MVCC, and query plan clarity.',
  },
  {
    keywords: ['postgresql', 'sql'],
    title: 'Learn PostgreSQL Full Course for Beginners',
    channelName: 'freeCodeCamp.org',
    url: 'https://www.youtube.com/watch?v=qw--VYLpxG4',
    resourceType: 'youtube_course',
    reviewHighlight: 'Millions of views with overwhelmingly positive reviews for practical SQL mastery.',
    levelPreference: 'beginner',
  },
  {
    keywords: ['docker', 'kubernetes', 'ci/cd', 'devops', 'linux'],
    title: 'Docker & Kubernetes Zero-to-Production',
    channelName: 'TechWorld with Nana',
    url: 'https://www.youtube.com/@TechWorldwithNana',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Gold-standard DevOps channel praised for visual container orchestration walkthroughs.',
  },
  {
    keywords: ['aws', 'gcp', 'cloud'],
    title: 'Cloud Solutions & Practitioner Full Courses',
    channelName: 'freeCodeCamp.org',
    url: 'https://www.youtube.com/@freecodecamp',
    resourceType: 'youtube_channel',
    reviewHighlight: 'High completion ratings for full-length AWS & Google Cloud certification prep.',
  },
  {
    keywords: ['redis', 'kafka', 'caching', 'messaging'],
    title: 'Redis, Kafka & Event-Driven Architecture Tutorials',
    channelName: 'Piyush Garg',
    url: 'https://www.youtube.com/@piyushgargdev',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Clear hands-on examples connecting Redis locks, queues, and Kafka consumers.',
  },
  {
    keywords: ['java', 'spring boot', 'spring'],
    title: 'Spring Boot & Java Microservices Walkthrough',
    channelName: 'Amigoscode',
    url: 'https://www.youtube.com/@amigoscode',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Highly rated for clean Spring Boot REST APIs, JPA modeling, and Docker integration.',
  },
  {
    keywords: ['java', 'oop'],
    title: 'Java & Spring Core Fundamentals',
    channelName: 'Telusko',
    url: 'https://www.youtube.com/@Telusko',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Long-standing student favorite for OOP clarity and interview-ready Java basics.',
    levelPreference: 'beginner',
  },
  {
    keywords: ['python', 'machine learning', 'statistics', 'data'],
    title: 'Neural Networks: Zero to Hero & ML Intuition',
    channelName: 'Andrej Karpathy',
    url: 'https://www.youtube.com/@AndrejKarpathy',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Universally acclaimed first-principles ML implementation lectures.',
    levelPreference: 'intermediate',
  },
  {
    keywords: ['machine learning', 'statistics', 'linear algebra', 'data'],
    title: 'Essence of Neural Networks & Linear Algebra',
    channelName: '3Blue1Brown',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi',
    resourceType: 'youtube_course',
    reviewHighlight: 'World-renowned visual math explanations praised by ML engineers and students.',
    levelPreference: 'beginner',
  },
  {
    keywords: ['python', 'machine learning', 'product metrics', 'analytics'],
    title: 'End-to-End Python, ML & Data Science Playlists',
    channelName: 'Krish Naik',
    url: 'https://www.youtube.com/@krishnaik06',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Popular placement-oriented playlists covering EDA, ML models, and deployment.',
  },
  {
    keywords: ['c++', 'embedded', 'operating systems', 'computer networks', 'os', 'cn'],
    title: 'C++ Memory Model & Systems Engineering',
    channelName: 'The Cherno',
    url: 'https://www.youtube.com/@TheCherno',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Top reviews for deep C++, pointers, memory layout, and clean systems design.',
  },
  {
    keywords: ['operating systems', 'computer networks', 'dbms', 'academic', 'backlog', 'cs fundamentals'],
    title: 'OS, DBMS & Computer Networks Rapid Revision',
    channelName: 'Gate Smashers',
    url: 'https://www.youtube.com/@GateSmashers',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Trusted by engineering students for fast conceptual clarity before semester exams & interviews.',
  },
  {
    keywords: ['interview', 'resume', 'behavioral', 'drive application', 'round prep', 'mock'],
    title: 'Resume Framing & Behavioral STAR Interviews',
    channelName: 'Jeff Su',
    url: 'https://www.youtube.com/@JeffSu',
    resourceType: 'youtube_channel',
    reviewHighlight: 'Highly praised for crisp action-impact resume bullets and structured interview answers.',
  },
];

export function isYoutubeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be'
    );
  } catch {
    return false;
  }
}

export function resolveCuratedYoutubeResourcesForTopic(params: {
  topic: string;
  targetRole: TargetRole;
  practiceLevel: PracticeLevel;
  maxResults?: number;
}): ProposedMilestoneResourceDraft[] {
  const norm = params.topic.trim().toLowerCase();
  const limit = params.maxResults ?? 2;

  const scored = CURATED_YOUTUBE_COURSES.map((entry) => {
    let score = 0;
    for (const kw of entry.keywords) {
      if (norm === kw) {
        score += 10;
      } else if (norm.includes(kw) || kw.includes(norm)) {
        score += 6;
      }
    }
    if (entry.levelPreference === params.practiceLevel) {
      score += 2;
    }
    if (entry.roles?.includes(params.targetRole)) {
      score += 2;
    }
    return { entry, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  const uniqueUrls = new Set<string>();
  const picked: ProposedMilestoneResourceDraft[] = [];

  for (const item of scored) {
    if (picked.length >= limit) break;
    if (uniqueUrls.has(item.entry.url)) continue;
    uniqueUrls.add(item.entry.url);
    picked.push({
      title: item.entry.title,
      channelName: item.entry.channelName,
      url: item.entry.url,
      resourceType: item.entry.resourceType,
      reviewHighlight: item.entry.reviewHighlight,
      origin: 'curated',
    });
  }

  if (picked.length === 0) {
    // Role-aligned high-review fallback channel
    const fallback =
      params.targetRole === 'data_ml' || params.targetRole === 'product_analytics'
        ? CURATED_YOUTUBE_COURSES.find((c) => c.channelName === 'Krish Naik')
        : params.targetRole === 'cloud_devops'
          ? CURATED_YOUTUBE_COURSES.find((c) => c.channelName === 'TechWorld with Nana')
          : params.targetRole === 'embedded_core'
            ? CURATED_YOUTUBE_COURSES.find((c) => c.channelName === 'Gate Smashers')
            : CURATED_YOUTUBE_COURSES.find((c) => c.channelName === 'NeetCode');

    if (fallback) {
      picked.push({
        title: fallback.title,
        channelName: fallback.channelName,
        url: fallback.url,
        resourceType: fallback.resourceType,
        reviewHighlight: fallback.reviewHighlight,
        origin: 'curated',
      });
    }
  }

  return picked;
}

function sanitizeBriefText(value: string, maxLen: number): string {
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1).trimEnd()}…` : cleaned;
}

function hasConfiguredGeminiKey(): boolean {
  const raw = process.env.GEMINI_API_KEY?.trim() ?? '';
  return raw.length > 0 && raw !== 'MY_GEMINI_API_KEY' && raw !== 'YOUR_GEMINI_API_KEY';
}

export async function discoverGroundedYoutubeVideosForTopic(params: {
  topic: string;
  targetRole: TargetRole;
  practiceLevel: PracticeLevel;
  existingUrls?: readonly string[];
}): Promise<ProposedMilestoneResourceDraft[]> {
  if (!hasConfiguredGeminiKey()) {
    return [];
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const roleLabel = TARGET_ROLE_LABELS[params.targetRole];
  const levelLabel = PRACTICE_LEVEL_LABELS[params.practiceLevel];

  // Zero-PII query: only topic, role label, and study level.
  const prompt = [
    `Find 2 of the most positively reviewed YouTube channels or full tutorial playlists for learning "${sanitizeBriefText(params.topic, 80)}"`,
    `tailored to a ${roleLabel} student at the ${levelLabel} stage.`,
    'Focus on reputable educational engineering creators with strong student reviews. Briefly summarize why learners rate each positively.',
  ].join(' ');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const seen = new Set((params.existingUrls ?? []).map((u) => u.trim().toLowerCase()));
    const summaryText = sanitizeBriefText(
      response.text ?? 'Highly rated YouTube learning resource surfaced via Google Search grounding.',
      240,
    );

    const results: ProposedMilestoneResourceDraft[] = [];
    for (const chunk of chunks) {
      const uri = chunk.web?.uri?.trim();
      const title = chunk.web?.title?.trim();
      if (!uri || !isYoutubeUrl(uri)) continue;
      if (seen.has(uri.toLowerCase())) continue;
      seen.add(uri.toLowerCase());

      results.push({
        title: sanitizeBriefText(title || `${params.topic} — YouTube Course`, 160),
        channelName: 'YouTube (Search Grounded)',
        url: uri,
        resourceType: uri.includes('/@') || uri.includes('/c/') ? 'youtube_channel' : 'youtube_course',
        reviewHighlight: summaryText || 'Recommended in web search for positive learner reviews.',
        origin: 'search_grounded',
      });

      if (results.length >= 2) break;
    }

    return results;
  } catch (err: unknown) {
    logger.warn({ err, topic: params.topic }, 'YouTube Search grounding failed; keeping curated links');
    return [];
  }
}

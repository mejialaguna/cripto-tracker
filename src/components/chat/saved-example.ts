import type { ChatSource } from '@/lib/ai/chat/contract';

/**
 * A real question and answer from the live chat, copied word for word. It shows
 * what the AI does when the daily cap stops new answers. Never edit the answer;
 * replace the whole example with another real one, and its date.
 */
export const SAVED_EXAMPLE: {
  date: string;
  question: string;
  answer: string;
  sources: ChatSource[];
} = {
  date: '22 December 2026',
  question: 'What is the Bitcoin price now, and what is the 30-day high?',
  answer:
    'Bitcoin is at $48,719 as of 23:00 UTC today. Its 30-day high is $63,697.',
  sources: [{ label: 'BTC data', href: '/coin/BTC' }],
};

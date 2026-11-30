import { expect, it } from 'vitest';
import { closestTopics } from './localTopicSearch';

const vec = (score: number) => [score, Math.sqrt(1 - score ** 2)];

it('uses the memo to distinguish a matching situation from a reusable phrase', () => {
  const query = [1, 0];
  const candidates = [
    { id: 'different', values: vec(0.94), memo: vec(0.72) },
    { id: 'context', values: vec(0.84), memo: vec(0.90) },
    { id: 'unrelated', values: vec(0.72), memo: vec(0.68) },
  ];
  expect(closestTopics(query, query, candidates, 100)).toEqual(['context']);
  expect(closestTopics(query, query, candidates, 0)).toEqual(['different', 'context']);
  expect(closestTopics(query, query, candidates, 80)).toEqual(['context']);
});

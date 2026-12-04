import { describe, expect, test } from 'vitest';
import { at, branch, subNode } from './position.ts';

describe('at', () => {
  test('should place the base cell at the origin when col and row are 0', () => {
    const position = at(0, 0);

    expect(position).toEqual([0, 0]);
  });

  test('should step 260 per column and 200 per row when col and row are integers', () => {
    const position = at(2, 3);

    expect(position).toEqual([520, 600]);
  });

  test('should default to row 0 when no row is given', () => {
    const position = at(1);

    expect(position).toEqual([260, 0]);
  });

  test('should snap each coordinate to the nearest multiple of 20 when col and row are fractions', () => {
    const position = at(1.5, 0.5);

    expect(position).toEqual([400, 100]);
  });

  test('should allow negative cells when col or row is below 0', () => {
    const position = at(-1, -0.5);

    expect(position).toEqual([-260, -100]);
  });

  test('should name the faulty argument when col is not a finite number', () => {
    const call = () => at(Number.NaN, 0);

    expect(call).toThrow(/col/);
  });

  test('should name the faulty argument when row is not a finite number', () => {
    const call = () => at(0, Number.POSITIVE_INFINITY);

    expect(call).toThrow(/row/);
  });
});

describe('branch', () => {
  test('should return the at() position when there is a single output', () => {
    const position = branch(2, 0, 1, 1);

    expect(position).toEqual(at(2, 1));
  });

  test('should place two outputs half a row above and below the row when count is 2', () => {
    const positions = [branch(2, 0, 2, 1), branch(2, 1, 2, 1)];

    expect(positions).toEqual([at(2, 0.5), at(2, 1.5)]);
  });

  test('should place three outputs one row apart around the row when count is 3', () => {
    const positions = [branch(1, 0, 3), branch(1, 1, 3), branch(1, 2, 3)];

    expect(positions).toEqual([at(1, -1), at(1, 0), at(1, 1)]);
  });

  test('should name count when count is not a positive integer', () => {
    const call = () => branch(1, 0, 0);

    expect(call).toThrow(/count/);
  });

  test('should name index when index is outside the outputs', () => {
    const call = () => branch(1, 2, 2);

    expect(call).toThrow(/index/);
  });

  test('should name index when index is not an integer', () => {
    const call = () => branch(1, 0.5, 2);

    expect(call).toThrow(/index/);
  });

  test('should name the faulty argument when an argument is not a finite number', () => {
    const call = () => branch(1, 0, 2, Number.NaN);

    expect(call).toThrow(/row/);
  });
});

describe('subNode', () => {
  test('should place the first sub-node one row under the agent when index is 0', () => {
    const position = subNode(at(2, 1), 0);

    expect(position).toEqual([520, 400]);
  });

  test('should step 140 to the right per sub-node when index grows', () => {
    const position = subNode(at(2, 1), 2);

    expect(position).toEqual([800, 400]);
  });

  test('should snap to the nearest multiple of 20 when the agent is off the grid', () => {
    const position = subNode([105, 13], 1);

    expect(position).toEqual([240, 220]);
  });

  test('should name index when index is negative', () => {
    const call = () => subNode(at(0), -1);

    expect(call).toThrow(/index/);
  });

  test('should name the agent position when it is not finite', () => {
    const call = () => subNode([Number.NaN, 0], 0);

    expect(call).toThrow(/agentPosition/);
  });
});

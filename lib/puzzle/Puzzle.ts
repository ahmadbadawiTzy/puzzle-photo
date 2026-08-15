import { fisherYates } from '../utils/Utils';

export interface PuzzlePiece {
  id: number;
  correctIndex: number;
  currentIndex: number;
  sourceRect: { x: number; y: number; width: number; height: number };
}

export type PuzzleBoard = PuzzlePiece[];

export class Puzzle {
  static readonly GRID_ROWS = 3;
  static readonly GRID_COLS = 3;

  static generatePieces(photoCanvas: HTMLCanvasElement, rows = Puzzle.GRID_ROWS, cols = Puzzle.GRID_COLS): PuzzlePiece[] {
    const W = photoCanvas.width;
    const H = photoCanvas.height;
    if (!W || !H || rows <= 0 || cols <= 0) {
      throw new Error('Invalid photo dimensions for puzzle generation');
    }
    const pieces: PuzzlePiece[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const correctIndex = row * cols + col;
        pieces.push({
          id: correctIndex,
          correctIndex,
          currentIndex: correctIndex,
          sourceRect: { x: (col * W) / cols, y: (row * H) / rows, width: W / cols, height: H / rows },
        });
      }
    }
    return pieces;
  }

  // Board = array N piece diindeks oleh currentIndex (slot 0..N-1).
  static piecesToBoard(pieces: PuzzlePiece[]): PuzzleBoard {
    const board = new Array(pieces.length) as PuzzleBoard;
    for (const p of pieces) board[p.currentIndex] = p;
    return board;
  }

  static shufflePieces(pieces: PuzzlePiece[]): PuzzlePiece[] {
    let shuffled: number[];
    let guard = 0;
    do {
      shuffled = fisherYates(pieces.map((p) => p.correctIndex));
      guard++;
    } while (Puzzle.isSolvedIndices(shuffled) && guard < 100);
    return pieces.map((p, i) => ({ ...p, currentIndex: shuffled[i] }));
  }

  private static isSolvedIndices(indices: number[]): boolean {
    return indices.every((v, i) => v === i);
  }

  static isSolved(board: PuzzleBoard | null): boolean {
    if (!board) return false;
    for (let i = 0; i < board.length; i++) {
      const piece = board[i];
      if (!piece || piece.currentIndex !== piece.correctIndex) return false;
    }
    return true;
  }

  static countCorrect(board: PuzzleBoard): number {
    let n = 0;
    for (let i = 0; i < board.length; i++) {
      if (board[i] && board[i].currentIndex === board[i].correctIndex) n++;
    }
    return n;
  }

  static swapPieces(board: PuzzleBoard, indexA: number, indexB: number): PuzzleBoard {
    if (indexA === indexB) return board;
    const next = board.slice() as PuzzleBoard;
    const a = next[indexA];
    const b = next[indexB];
    next[indexA] = { ...b, currentIndex: indexA };
    next[indexB] = { ...a, currentIndex: indexB };
    return next;
  }
}

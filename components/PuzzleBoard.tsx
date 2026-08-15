'use client';

import { useRef, useState } from 'react';
import type { PuzzleBoard as Board } from '@/lib/puzzle/Puzzle';
import { clamp } from '@/lib/utils/Utils';

interface Props {
  board: Board;
  rows: number;
  cols: number;
  imageUrl: string;
  imageAspect: number;
  onSwap: (indexA: number, indexB: number) => void;
}

interface DragState {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

// Grid puzzle geser dengan Pointer Events (mouse + touch) + tap-to-swap +
// keyboard (Enter/Space). Selama drag, transform piece dimanipulasi langsung
// via DOM ref — React hanya re-render saat terjadi swap (state board).
export default function PuzzleBoard({ board, rows, cols, imageUrl, imageAspect, onSwap }: Props) {
  const boardRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<DragState | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const aspectStyle =
    imageAspect >= 1 ? { aspectRatio: `${imageAspect} / 1` } : { aspectRatio: `1 / ${1 / imageAspect}` };

  // Aspek satu sel = (W/cols)/(H/rows) = imageAspect * rows/cols.
  const cellAspect = (imageAspect * rows) / cols;

  const slotFromPointer = (clientX: number, clientY: number): number => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return -1;
    const col = clamp(Math.floor(((clientX - rect.left) / rect.width) * cols), 0, cols - 1);
    const row = clamp(Math.floor(((clientY - rect.top) / rect.height) * rows), 0, rows - 1);
    return row * cols + col;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, index: number) => {
    if (dragState.current) return;
    dragState.current = { index, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    e.currentTarget.classList.add('is-dragging');
    e.currentTarget.style.zIndex = '10';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragState.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
    e.currentTarget.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
  };

  const resetDrag = (el: HTMLDivElement | null) => {
    dragState.current = null;
    if (el) {
      el.classList.remove('is-dragging');
      el.style.transform = '';
      el.style.zIndex = '';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>, index: number) => {
    const d = dragState.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const isDrag = d.moved;
    resetDrag(e.currentTarget);

    if (isDrag) {
      const dropSlot = slotFromPointer(e.clientX, e.clientY);
      if (dropSlot !== -1 && dropSlot !== index) onSwap(index, dropSlot);
    } else {
      // Tap-to-swap: pilih dulu, tap kedua (berbeda) = swap.
      setSelectedIndex((prev) => {
        if (prev === null) return index;
        if (prev === index) return null;
        onSwap(prev, index);
        return null;
      });
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragState.current;
    if (d && d.pointerId === e.pointerId) resetDrag(e.currentTarget);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, index: number) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    setSelectedIndex((prev) => {
      if (prev === null) return index;
      if (prev === index) return null;
      onSwap(prev, index);
      return null;
    });
  };

  return (
    <div
      ref={boardRef}
      className="puzzle-board"
      style={{
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
        ...aspectStyle,
      }}
    >
      {board.map((piece, slot) => {
        const srcRow = Math.floor(piece.correctIndex / cols);
        const srcCol = piece.correctIndex % cols;
        const posX = cols > 1 ? (srcCol / (cols - 1)) * 100 : 50;
        const posY = rows > 1 ? (srcRow / (rows - 1)) * 100 : 50;
        return (
          <div
            key={piece.id}
            className={`puzzle-piece${selectedIndex === slot ? ' is-selected' : ''}`}
            tabIndex={0}
            role="button"
            aria-label={`Potongan puzzle ${slot + 1}`}
            onPointerDown={(e) => handlePointerDown(e, slot)}
            onPointerMove={(e) => handlePointerMove(e)}
            onPointerUp={(e) => handlePointerUp(e, slot)}
            onPointerCancel={(e) => handlePointerCancel(e)}
            onKeyDown={(e) => handleKeyDown(e, slot)}
            style={{
              aspectRatio: `${cellAspect} / 1`,
              backgroundImage: `url(${imageUrl})`,
              backgroundSize: `${cols * 100}% ${rows * 100}%`,
              backgroundPosition: `${posX}% ${posY}%`,
            }}
          />
        );
      })}
    </div>
  );
}

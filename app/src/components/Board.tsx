import { useEffect, useRef } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { FaCaretDown } from "react-icons/fa";
import {
  COLS,
  PLAYER_A,
  PLAYER_B,
  getAvailableRow,
  type Board as BoardState,
  type Move,
  type Player,
} from "../gameLogic";

const TAP_MOVE_LIMIT = 14;

type PlayerVisual = {
  token: "red" | "yellow";
};

type PendingDrop = {
  id: string;
  move: Move;
};

type BoardProps = {
  board: BoardState;
  currentPlayer: Player;
  playerVisuals: Record<Player, PlayerVisual>;
  winningCells: string[];
  lastMove: Move | null;
  disabled: boolean;
  hoverColumn: number | null;
  onHoverColumn: (column: number | null) => void;
  onColumn: (column: number) => void;
  pendingDrop: PendingDrop | null;
};

type ActivePointer = {
  id: number;
  type: string;
  startX: number;
  startY: number;
  startColumn: number | null;
  moved: boolean;
};

function discClass(cell: number, playerVisuals: Record<Player, PlayerVisual>): string {
  if (cell === PLAYER_A || cell === PLAYER_B) return playerVisuals[cell].token;
  return "";
}

export function Board({
  board,
  currentPlayer,
  playerVisuals,
  winningCells,
  lastMove,
  disabled,
  hoverColumn,
  onHoverColumn,
  onColumn,
  pendingDrop,
}: BoardProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<ActivePointer | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const activeColumn = pendingDrop ? null : hoverColumn;

  useEffect(() => {
    return () => {
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (hoverColumn === null) return undefined;

    function clearIfOutside(clientX: number, clientY: number) {
      const rect = gridRef.current?.getBoundingClientRect();
      if (!rect) return;
      const inside =
        clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
      if (!inside) onHoverColumn(null);
    }

    function handlePointerMove(event: PointerEvent) {
      clearIfOutside(event.clientX, event.clientY);
    }

    function handleTouchMove(event: TouchEvent) {
      const touch = event.touches[0];
      if (touch) clearIfOutside(touch.clientX, touch.clientY);
    }

    function clearHover() {
      onHoverColumn(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("mousemove", handlePointerMove);
    window.addEventListener("pointerup", clearHover);
    window.addEventListener("touchmove", handleTouchMove);
    window.addEventListener("touchend", clearHover);
    window.addEventListener("touchcancel", clearHover);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("pointerup", clearHover);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", clearHover);
      window.removeEventListener("touchcancel", clearHover);
    };
  }, [hoverColumn, onHoverColumn]);

  function isColumnPlayable(column: number): boolean {
    return !disabled && !pendingDrop && getAvailableRow(board, column) !== -1;
  }

  function columnFromPoint(clientX: number, clientY: number): number | null {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return null;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }

    const rawColumn = Math.floor(((clientX - rect.left) / rect.width) * COLS);
    const column = Math.max(0, Math.min(COLS - 1, rawColumn));
    return isColumnPlayable(column) ? column : null;
  }

  function updateColumnFromEvent(event: ReactPointerEvent<HTMLDivElement>): number | null {
    if (disabled || pendingDrop) {
      onHoverColumn(null);
      return null;
    }

    const column = columnFromPoint(event.clientX, event.clientY);
    onHoverColumn(column);
    return column;
  }

  function suppressSyntheticClick() {
    suppressNextClickRef.current = true;
    if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 450);
  }

  function startPointerTracking(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || pendingDrop) {
      onHoverColumn(null);
      return;
    }

    if (event.pointerType === "mouse") {
      updateColumnFromEvent(event);
      return;
    }

    const startColumn = columnFromPoint(event.clientX, event.clientY);
    activePointerRef.current = {
      id: event.pointerId,
      type: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      startColumn,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    onHoverColumn(startColumn);
    event.preventDefault();
  }

  function movePointerTracking(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || pendingDrop) {
      onHoverColumn(null);
      return;
    }

    const activePointer = activePointerRef.current;
    if (event.pointerType === "mouse" && !activePointer) {
      updateColumnFromEvent(event);
      return;
    }

    if (activePointer?.id === event.pointerId) {
      const nextColumn = updateColumnFromEvent(event);
      const movedX = Math.abs(event.clientX - activePointer.startX);
      const movedY = Math.abs(event.clientY - activePointer.startY);

      if (
        movedX > TAP_MOVE_LIMIT ||
        movedY > TAP_MOVE_LIMIT ||
        (nextColumn !== null && nextColumn !== activePointer.startColumn)
      ) {
        activePointer.moved = true;
      }

      if (event.pointerType !== "mouse") event.preventDefault();
    }
  }

  function stopPointerTracking(event: ReactPointerEvent<HTMLDivElement>) {
    const activePointer = activePointerRef.current;
    const releaseColumn = columnFromPoint(event.clientX, event.clientY);

    if (activePointer?.id === event.pointerId) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      activePointerRef.current = null;
      onHoverColumn(null);

      if (activePointer.type !== "mouse") {
        suppressSyntheticClick();
        event.preventDefault();
        if (!activePointer.moved && releaseColumn !== null) onColumn(releaseColumn);
      }
      return;
    }

    if (event.pointerType !== "mouse") onHoverColumn(null);
  }

  function cancelPointerTracking(event: ReactPointerEvent<HTMLDivElement>) {
    if (activePointerRef.current?.id === event.pointerId) {
      activePointerRef.current = null;
    }
    onHoverColumn(null);
  }

  function leaveBoard(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" || !activePointerRef.current) {
      onHoverColumn(null);
    }
  }

  function selectColumn(column: number) {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }

    onHoverColumn(null);
    onColumn(column);
  }

  return (
    <div
      className={`board-shell ${disabled && !pendingDrop ? "is-locked" : ""}`}
      onPointerMove={movePointerTracking}
      onPointerDown={startPointerTracking}
      onPointerUp={stopPointerTracking}
      onPointerCancel={cancelPointerTracking}
      onPointerLeave={leaveBoard}
      onMouseLeave={() => onHoverColumn(null)}
      onTouchEnd={() => onHoverColumn(null)}
      onTouchCancel={() => onHoverColumn(null)}
    >
      <div className="column-preview" aria-hidden="true">
        {Array.from({ length: COLS }, (_, index) => (
          <div key={index} className="preview-slot">
            {activeColumn === index && (
              <span className={`drop-arrow ${playerVisuals[currentPlayer].token}`}>
                <FaCaretDown />
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="board-grid" ref={gridRef} role="grid" aria-label="四子棋棋盤">
        {board.map((row, rowIndex) =>
          row.map((cell, columnIndex) => {
            const key = `${rowIndex}-${columnIndex}`;
            const isWinner = winningCells.includes(key);
            const isLast = lastMove?.row === rowIndex && lastMove?.column === columnIndex;
            const isFallingTarget =
              pendingDrop?.move.row === rowIndex && pendingDrop.move.column === columnIndex;
            const columnPlayable = isColumnPlayable(columnIndex);
            const fallingStyle = {
              "--drop-distance": `${(pendingDrop?.move.row ?? 0) + 1}00%`,
            } as CSSProperties;

            return (
              <button
                key={key}
                type="button"
                className={`cell ${discClass(cell, playerVisuals)} ${isWinner ? "winner" : ""} ${
                  isLast ? "last" : ""
                } ${isFallingTarget ? "fall-target" : ""}`}
                aria-label={`第 ${columnIndex + 1} 欄第 ${rowIndex + 1} 格`}
                disabled={!columnPlayable}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse" && columnPlayable) onHoverColumn(columnIndex);
                }}
                onFocus={() => {
                  if (columnPlayable) onHoverColumn(columnIndex);
                }}
                onClick={() => selectColumn(columnIndex)}
              >
                {isFallingTarget && pendingDrop && (
                  <span
                    key={pendingDrop.id}
                    className={`falling-disc ${playerVisuals[pendingDrop.move.player].token}`}
                    style={fallingStyle}
                  />
                )}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}

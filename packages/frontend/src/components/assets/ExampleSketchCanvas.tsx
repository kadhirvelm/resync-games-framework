"use client";

import { Eraser, Pen, Plus, Trash2, Undo2 } from "lucide-react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/lib/radix";
import styles from "./ImageVariationPanel.module.scss";

const CANVAS_SIZE = 512;
const MAX_UNDO_STEPS = 20;

const COLOR_SWATCHES = [
  "#18181b",
  "#57534e",
  "#78350f",
  "#3f6212",
  "#15803d",
  "#0f766e",
  "#1d4ed8",
  "#b45309",
  "#b91c1c",
] as const;

type DrawTool = "pen" | "eraser";

interface ExampleSketchCanvasProps {
  /** Whether the user can add another example image to the current batch. */
  canAdd: boolean;
  /** Disables drawing and actions while a generation is running. */
  disabled: boolean;
  /** Optional example data URL loaded onto the canvas when the user wants to tweak it. */
  loadedImage?: { dataUrl: string; nonce: number } | null;
  /** Called with a PNG data URL when the user clicks "Add drawing". */
  onAddDrawing: (dataUrl: string) => void;
}

/**
 * Interactive pointer-enabled sketchbook canvas for drawing example assets
 * (supports mouse, touch, and stylus pressure) and adding them to a variation batch.
 * @param props - Add/disable state, optional image to load, and add callback
 */
export function ExampleSketchCanvas({
  canAdd,
  disabled,
  loadedImage,
  onAddDrawing,
}: ExampleSketchCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const [tool, setTool] = useState<DrawTool>("pen");
  const [color, setColor] = useState<string>(COLOR_SWATCHES[0]);
  const [brushSize, setBrushSize] = useState<number>(6);
  const [hasInk, setHasInk] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  const fillWhite = useCallback((ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) {
      return;
    }
    fillWhite(ctx);
  }, [fillWhite]);

  const pushUndoSnapshot = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) {
      return;
    }
    const snapshot = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    undoStackRef.current.push(snapshot);
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    setCanUndo(true);
  }, []);

  useEffect(() => {
    if (!loadedImage) {
      return;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) {
      return;
    }
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) {
        return;
      }
      pushUndoSnapshot();
      fillWhite(ctx);
      const scale = Math.min(
        CANVAS_SIZE / image.width,
        CANVAS_SIZE / image.height,
      );
      const drawWidth = image.width * scale;
      const drawHeight = image.height * scale;
      const offsetX = (CANVAS_SIZE - drawWidth) / 2;
      const offsetY = (CANVAS_SIZE - drawHeight) / 2;
      ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
      setHasInk(true);
    };
    image.src = loadedImage.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [fillWhite, loadedImage, pushUndoSnapshot]);

  const clearCanvas = useCallback(
    (saveUndo: boolean) => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) {
        return;
      }
      if (saveUndo) {
        pushUndoSnapshot();
      } else {
        undoStackRef.current = [];
        setCanUndo(false);
      }
      fillWhite(ctx);
      setHasInk(false);
    },
    [fillWhite, pushUndoSnapshot],
  );

  const handleUndo = () => {
    const ctx = canvasRef.current?.getContext("2d");
    const previous = undoStackRef.current.pop();
    if (!ctx || !previous) {
      return;
    }
    ctx.putImageData(previous, 0, 0);
    setCanUndo(undoStackRef.current.length > 0);
    setHasInk(true);
  };

  const getPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CANVAS_SIZE,
      y: ((event.clientY - rect.top) / rect.height) * CANVAS_SIZE,
    };
  };

  const strokeLine = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    pressure: number,
  ) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) {
      return;
    }
    const widthFactor = pressure > 0 ? 0.55 + pressure * 0.9 : 1;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = tool === "eraser" ? "#ffffff" : color;
    ctx.lineWidth = brushSize * widthFactor;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) {
      return;
    }
    const point = getPoint(event);
    if (!point) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    pushUndoSnapshot();
    drawingRef.current = true;
    lastPointRef.current = point;
    strokeLine(point, point, event.pressure);
    setHasInk(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) {
      return;
    }
    const point = getPoint(event);
    const previous = lastPointRef.current;
    if (!point || !previous) {
      return;
    }
    strokeLine(previous, point, event.pressure);
    lastPointRef.current = point;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleAddDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk || !canAdd || disabled) {
      return;
    }
    onAddDrawing(canvas.toDataURL("image/png"));
    clearCanvas(false);
  };

  return (
    <div className={styles.sketchCard}>
      <div className={styles.toolbar}>
        <div className={styles.toolGroup}>
          <button
            aria-label="Pen tool"
            className={
              tool === "pen" ? styles.toolButtonActive : styles.toolButton
            }
            disabled={disabled}
            onClick={() => setTool("pen")}
            type="button"
          >
            <Pen size={14} />
          </button>
          <button
            aria-label="Eraser tool"
            className={
              tool === "eraser" ? styles.toolButtonActive : styles.toolButton
            }
            disabled={disabled}
            onClick={() => setTool("eraser")}
            type="button"
          >
            <Eraser size={14} />
          </button>
        </div>

        <label className={styles.sizeControl}>
          <span>Size</span>
          <input
            disabled={disabled}
            max={28}
            min={2}
            onChange={(event) => setBrushSize(Number(event.target.value))}
            type="range"
            value={brushSize}
          />
        </label>

        <div className={styles.toolGroup}>
          <button
            aria-label="Undo stroke"
            className={styles.toolButton}
            disabled={disabled || !canUndo}
            onClick={handleUndo}
            type="button"
          >
            <Undo2 size={14} />
          </button>
          <button
            aria-label="Clear canvas"
            className={styles.toolButton}
            disabled={disabled}
            onClick={() => clearCanvas(true)}
            type="button"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className={styles.canvasFrame}>
        <canvas
          aria-label="Sketch an example image"
          className={styles.sketchCanvas}
          height={CANVAS_SIZE}
          onPointerCancel={handlePointerUp}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          ref={canvasRef}
          width={CANVAS_SIZE}
        />
      </div>

      <div className={styles.swatchRow}>
        {COLOR_SWATCHES.map((swatch) => (
          <button
            aria-label={`Color ${swatch}`}
            className={
              tool === "pen" && color === swatch
                ? styles.swatchActive
                : styles.swatch
            }
            disabled={disabled}
            key={swatch}
            onClick={() => {
              setColor(swatch);
              setTool("pen");
            }}
            style={{ backgroundColor: swatch }}
            type="button"
          />
        ))}
        <input
          aria-label="Custom ink color"
          className={styles.colorInput}
          disabled={disabled}
          onChange={(event) => {
            setColor(event.target.value);
            setTool("pen");
          }}
          type="color"
          value={color}
        />
      </div>

      <div className={styles.sketchFooter}>
        <span className={styles.hintText}>
          Sketch one example, add it, then draw or tweak a couple more.
        </span>
        <Button
          disabled={disabled || !hasInk || !canAdd}
          onClick={handleAddDrawing}
          variant="solid"
        >
          <Plus aria-hidden="true" size={14} />
          Add drawing
        </Button>
      </div>
    </div>
  );
}

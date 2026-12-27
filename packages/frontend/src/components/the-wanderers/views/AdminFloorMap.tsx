"use client";

import {
  ArrowLeft,
  ArrowRight,
  Crown,
  Diamond,
  MapPin,
  Swords,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type AdminFloorMapSnapshot,
  type AdminFloorRoomSnapshot,
  buildAdminFloorMaps,
} from "../logic/adminFloorMap";
import type { GridPoint } from "../logic/wandererSimulation";
import styles from "./AdminFloorMap.module.scss";

export interface AdminFloorMapProps {
  initialFloorNumber?: 1 | 2 | 3;
  onClose: () => void;
  onTeleportToRoom: (roomId: string) => void;
}

/** Draws the floor at a uniform scale with selectable room shapes and nonblocking labels. */
function FloorDiagram({
  floor,
  selected,
  preview,
  inspect,
  select,
}: {
  floor: AdminFloorMapSnapshot;
  selected?: string;
  preview?: string;
  inspect: (id?: string) => void;
  select: (id: string) => void;
}) {
  const diagram = useRef<HTMLDivElement>(null);
  // Pan only the map, not the dialog, when choosing a distant room from the list.
  useEffect(() => {
    if (!selected) return;
    const viewport = diagram.current?.parentElement;
    const target = diagram.current?.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"]',
    );
    if (viewport && target)
      viewport.scrollLeft =
        target.offsetLeft + (target.offsetWidth - viewport.clientWidth) / 2;
  }, [selected]);
  const { minX, maxX, minY, maxY } = floor.bounds;
  const w = (maxX - minX) * 5,
    h = (maxY - minY) * 5;
  /** Projects a world location into the north-up diagram. */
  const project = ({ x, y }: GridPoint) => ({
    x: (x - minX) * 5,
    y: (maxY - y) * 5,
  });
  return (
    <div
      className={styles.diagram}
      ref={diagram}
      style={{ aspectRatio: `${w}/${h}` }}
    >
      {floor.rooms.map((room) => {
        const vertices = room.polygon.map(project);
        const left = Math.min(...vertices.map((p) => p.x));
        const top = Math.min(...vertices.map((p) => p.y));
        const width = Math.max(...vertices.map((p) => p.x)) - left;
        const height = Math.max(...vertices.map((p) => p.y)) - top;
        const points = vertices
          .map(
            ({ x, y }) =>
              `${(100 * (x - left)) / width}% ${(100 * (y - top)) / height}%`,
          )
          .join(",");
        return (
          <button
            aria-label={`${room.name}, ${room.totalEnemyCount} enemies`}
            aria-pressed={room.id === selected}
            className={styles.room}
            data-preview={room.id === preview}
            data-role={room.role}
            key={room.id}
            onBlur={() => inspect()}
            onClick={() => select(room.id)}
            onFocus={() => inspect(room.id)}
            onMouseEnter={() => inspect(room.id)}
            onMouseLeave={() => inspect()}
            style={{
              clipPath: `polygon(${points})`,
              height: `${(100 * height) / h}%`,
              left: `${(100 * left) / w}%`,
              top: `${(100 * top) / h}%`,
              width: `${(100 * width) / w}%`,
            }}
            type="button"
          />
        );
      })}
      <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`}>
        {floor.rooms.map((room) => (
          <polygon
            fill="none"
            key={room.id}
            points={room.polygon
              .map((pt) => {
                const p = project(pt);
                return `${p.x},${p.y}`;
              })
              .join(" ")}
            stroke="#28384a66"
            strokeWidth="2"
          />
        ))}
        {[...floor.walls, ...floor.doorways].map((line) => {
          const a = project(line.from),
            b = project(line.to);
          const door = floor.doorways.some((d) => d.id === line.id);
          return (
            <line
              key={line.id}
              stroke={door ? "#aa6227" : "#324154"}
              strokeDasharray={door ? "6 5" : undefined}
              strokeWidth={door ? 2 : 3}
              x1={a.x}
              x2={b.x}
              y1={a.y}
              y2={b.y}
            />
          );
        })}
        {floor.rooms.map((room) => {
          const { x, y } = project(room.center);
          // Nudge labels away from the narrow tips of Earth’s triangular rooms.
          const shift =
            { "earth-ese": 20, "earth-se-south": -14, "earth-wnw": 35 }[
              room.id
            ] ?? 0;
          const lines =
            room.name.length > 15 && room.id !== "earth-wnw"
              ? room.name.split(" ")
              : [room.name];
          let badge = String(room.totalEnemyCount);
          if (room.hasAlpha) badge = `Alpha · ${badge}`;
          if (room.hasBoss) badge = `Boss · ${badge}`;
          const size = room.hasAlpha || room.hasBoss ? 76 : 26;
          return (
            <g
              className={styles.label}
              key={room.id}
              textAnchor="middle"
              transform={`translate(${x + shift} ${y - 3})`}
            >
              {lines.map((line, i) => (
                <text key={line} y={i * 16 - (lines.length - 1) * 8 - 5}>
                  {line}
                </text>
              ))}
              <g transform={`translate(0 ${(lines.length - 1) * 8 + 13})`}>
                <rect
                  fill={room.totalEnemyCount ? "#263349" : "#fffaf0"}
                  height={21}
                  rx={10}
                  width={size}
                  x={-size / 2}
                  y={-10}
                />
                <text
                  fill={room.totalEnemyCount ? "white" : "#536072"}
                  fontSize="14"
                  y={5}
                >
                  {badge}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Shows the room roster without changing the confirmed destination on hover. */
function Roster({ room }: { room: AdminFloorRoomSnapshot }) {
  return (
    <div className={styles.roster}>
      <small>{room.role}</small>
      <h3>{room.name}</h3>
      <p>{room.description}</p>
      <strong>Enemies ({room.totalEnemyCount})</strong>
      {!room.enemies.length && <p>No enemies in this room.</p>}
      {room.enemies.map((enemy) => {
        let Icon = Swords;
        if (enemy.isAlpha) Icon = Diamond;
        if (enemy.isBoss) Icon = Crown;
        return (
          <div className={styles.enemy} key={enemy.name}>
            {enemy.portrait ? (
              <img alt="" height={40} src={enemy.portrait} width={40} />
            ) : (
              <Icon size={22} />
            )}
            <span>{enemy.name}</span>
            {enemy.isAlpha && <b>Alpha</b>}
            {enemy.isBoss && <b>Boss</b>}
            {enemy.count > 1 && <strong>×{enemy.count}</strong>}
          </div>
        );
      })}
      {room.reward && (
        <p>
          <strong>Reward:</strong> {room.reward}
        </p>
      )}
    </div>
  );
}

/** Lets creators preview rooms, pin one destination and explicitly start a solo preview. */
export function AdminFloorMap({
  initialFloorNumber = 1,
  onClose,
  onTeleportToRoom,
}: AdminFloorMapProps) {
  const floors = useMemo(() => buildAdminFloorMaps(), []);
  const [number, setNumber] = useState(initialFloorNumber);
  const [selected, setSelected] = useState<string>();
  const [hover, setHover] = useState<string>();
  const floor = floors.find((f) => f.floorNumber === number);
  if (!floor) return null;
  const destination = floor.rooms.find((r) => r.id === selected);
  const room = floor.rooms.find((r) => r.id === hover) ?? destination;
  /** Pins the clicked room until the next selection or floor change. */
  function choose(id: string) {
    setSelected(id);
    setHover(undefined);
  }
  return (
    <div className={styles.modal}>
      <header>
        <button onClick={onClose} type="button">
          <ArrowLeft size={17} /> Admin
        </button>
        <h2 id="wanderers-menu-title">Floor map teleport</h2>
        <div className={styles.floors}>
          {floors.map((f) => (
            <button
              aria-pressed={number === f.floorNumber}
              key={f.biome}
              onClick={() => {
                if (number !== f.floorNumber) {
                  setNumber(f.floorNumber);
                  choose("");
                }
              }}
              type="button"
            >
              <i style={{ background: f.accentColor }} />
              {f.label}
            </button>
          ))}
        </div>
      </header>
      <div className={styles.body}>
        <section className={styles.atlas}>
          <div className={styles.caption}>
            <h3>{floor.regionName}</h3>
            <p>Select a room, then press Teleport.</p>
          </div>
          <div className={styles.scroll} key={floor.biome}>
            <FloorDiagram
              floor={floor}
              inspect={setHover}
              preview={hover}
              select={choose}
              selected={selected}
            />
          </div>
          <div className={styles.key}>
            <b>3</b> Enemies <i /> Door <span /> Selected
          </div>
        </section>
        <aside>
          <select
            aria-label="Choose a room"
            onChange={(e) => choose(e.target.value)}
            value={selected ?? ""}
          >
            <option disabled={true} value="">
              Choose a room…
            </option>
            {floor.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {room ? (
            <Roster key={room.id} room={room} />
          ) : (
            <div className={styles.start}>
              <MapPin size={30} />
              <h3>Where to?</h3>
              <p>
                Select a room on the map or use the list above to see who’s
                inside.
              </p>
            </div>
          )}
          <footer>
            <p>
              Keeps your current character, level, evolution, gear, and items.
            </p>
            <button
              disabled={!destination}
              onClick={() => {
                if (destination) onTeleportToRoom(destination.id);
              }}
              type="button"
            >
              {destination
                ? `Teleport to ${destination.name}`
                : "Select a room first"}
              <ArrowRight size={18} />
            </button>
          </footer>
        </aside>
      </div>
    </div>
  );
}

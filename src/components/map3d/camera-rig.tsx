"use client";

import { useCallback, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { Box3, Vector3 } from "three";
import type { FloorScene } from "@/lib/map/types";
import { useViewStore } from "@/stores/view-store";

export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=listbox]"));
}

export function fitFloor(c: CameraControls, width: number, height: number, viewportW: number, viewportH: number, animated = true) {
  const W = width / 100, H = height / 100, dist = Math.max(W, H);
  void c.setLookAt(W / 2 + dist * 0.8, dist * 0.95, H / 2 + dist * 0.8, W / 2, 0, H / 2, animated);
  const projectedW = (W + H) / Math.sqrt(2);
  const projectedH = projectedW * 0.65 + 2;
  void c.zoomTo(Math.max(2, Math.min(viewportW / (projectedW + 5), viewportH / (projectedH + 4))), animated);
}

const ACTION = CameraControlsImpl.ACTION;
export function CameraRig({ scene, controlsRef, editing, panMode = false }: { scene: FloorScene; controlsRef: React.RefObject<CameraControls | null>; editing: boolean; /** 编辑器的「平移」工具：左键改为平移 */ panMode?: boolean }) {
  const leftPans = !editing || panMode;
  const { size, gl, invalidate } = useThree();
  const flyTo = useViewStore((s) => s.flyTo);
  const fitted = useRef("");
  const keys = useRef(new Set<string>());
  const fit = useCallback((animated = true) => {
    if (controlsRef.current) fitFloor(controlsRef.current, scene.floor.width, scene.floor.height, size.width - (editing ? Math.min(250, size.width * 0.2) : 0), size.height, animated);
  }, [controlsRef, editing, scene.floor.width, scene.floor.height, size.width, size.height]);

  useEffect(() => {
    if (size.width && size.height && fitted.current !== scene.floor.id) {
      fit(false);
      fitted.current = scene.floor.id;
    }
    const c = controlsRef.current;
    if (c) c.setBoundary(new Box3(new Vector3(-5, 0, -5), new Vector3(scene.floor.width / 100 + 5, 3, scene.floor.height / 100 + 5)));
  }, [fit, controlsRef, scene.floor, size.width, size.height]);

  useEffect(() => {
    if (!flyTo || editing) return;
    const seat = scene.seats.find((s) => s.id === flyTo.seatId), c = controlsRef.current;
    if (!seat || !c) return;
    void c.moveTo((seat.x + seat.w / 2) / 100, 0, (seat.y + seat.h / 2) / 100, true);
    void c.zoomTo(Math.min(size.width, size.height) / 8, true);
  }, [flyTo, editing, scene.seats, controlsRef, size.width, size.height]);

  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    const reset = () => {
      keys.current.clear();
      c.mouseButtons.left = leftPans ? ACTION.TRUCK : ACTION.NONE;
      c.touches.one = leftPans ? ACTION.TOUCH_TRUCK : ACTION.NONE;
      gl.domElement.style.setProperty("cursor", leftPans ? "grab" : "crosshair");
    };
    const grab = (e: PointerEvent) => {
      if (e.button === 0 && c.mouseButtons.left === ACTION.TRUCK) gl.domElement.style.setProperty("cursor", "grabbing");
    };
    const release = () => {
      if (c.mouseButtons.left === ACTION.TRUCK) gl.domElement.style.setProperty("cursor", "grab");
    };
    reset();
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || document.querySelector('[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if (key === " ") {
        c.mouseButtons.left = ACTION.TRUCK;
        gl.domElement.style.setProperty("cursor", "grab");
      } else if (["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
        keys.current.add(key);
        invalidate();
      } else if (key === "q" || key === "e") {
        if (!e.repeat) void c.rotate((key === "q" ? -1 : 1) * Math.PI / 4, 0, true);
      } else if (key === "+" || key === "=") void c.zoomTo(c.camera.zoom * 1.2, true);
      else if (key === "-") void c.zoomTo(c.camera.zoom / 1.2, true);
      else if (key === "0") fit();
      else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase());
      if (e.key === " ") reset();
    };
    const context = (e: Event) => e.preventDefault();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    gl.domElement.addEventListener("contextmenu", context);
    gl.domElement.addEventListener("pointerdown", grab);
    window.addEventListener("pointerup", release);
    return () => {
      reset();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
      gl.domElement.removeEventListener("contextmenu", context);
      gl.domElement.removeEventListener("pointerdown", grab);
      window.removeEventListener("pointerup", release);
    };
  }, [controlsRef, fit, gl, invalidate, leftPans]);

  useFrame((_, dt) => {
    const c = controlsRef.current, k = keys.current;
    if (!c || !k.size) return;
    const step = Math.min(dt, 0.05) * 600 / c.camera.zoom;
    void c.truck((Number(k.has("arrowright")) - Number(k.has("arrowleft"))) * step, 0, false);
    void c.forward((Number(k.has("arrowup")) - Number(k.has("arrowdown"))) * step, false);
    invalidate();
  });

  return <CameraControls ref={controlsRef} makeDefault minPolarAngle={0.04} maxPolarAngle={Math.PI / 2.35} minZoom={2} maxZoom={240} dollyToCursor smoothTime={0.16} draggingSmoothTime={0.08} dollySpeed={0.65} truckSpeed={1.5} mouseButtons={{ left: leftPans ? ACTION.TRUCK : ACTION.NONE, middle: ACTION.TRUCK, right: ACTION.ROTATE, wheel: ACTION.ZOOM }} touches={{ one: leftPans ? ACTION.TOUCH_TRUCK : ACTION.NONE, two: ACTION.TOUCH_ZOOM_TRUCK, three: ACTION.TOUCH_ROTATE }} />;
}

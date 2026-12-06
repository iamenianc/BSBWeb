import { useEffect, useRef } from 'react';
import type { BsbPalette } from '../theme/palettes';
import { AmbientStage } from './AmbientStage';

export interface ThreeStageHandle {
  triggerPageSweep: (direction: 1 | -1) => void;
  triggerBookRipple: () => void;
}

interface ThreeStageProps {
  palette: BsbPalette;
  atmosphereEnabled: boolean;
  animationsEnabled: boolean;
  stageRef?: React.MutableRefObject<ThreeStageHandle | null>;
}

export function ThreeStage({
  palette,
  atmosphereEnabled,
  animationsEnabled,
  stageRef,
}: ThreeStageProps) {
  const bgContainerRef = useRef<HTMLDivElement | null>(null);
  const fxContainerRef = useRef<HTMLDivElement | null>(null);
  const stageInstanceRef = useRef<AmbientStage | null>(null);
  const initialConfigRef = useRef({
    palette,
    atmosphereEnabled,
    animationsEnabled,
  });

  useEffect(() => {
    const bgEl = bgContainerRef.current;
    const fxEl = fxContainerRef.current;
    if (!bgEl || !fxEl) return;

    const init = initialConfigRef.current;
    const stage = new AmbientStage(bgEl, fxEl, init.palette, {
      atmosphereEnabled: init.atmosphereEnabled,
      animationsEnabled: init.animationsEnabled,
    });
    stageInstanceRef.current = stage;

    if (stageRef) {
      stageRef.current = {
        triggerPageSweep: stage.triggerPageSweep.bind(stage),
        triggerBookRipple: stage.triggerBookRipple.bind(stage),
      };
    }

    return () => {
      if (stageRef) stageRef.current = null;
      stage.dispose();
      stageInstanceRef.current = null;
    };
  }, [stageRef]);

  useEffect(() => {
    stageInstanceRef.current?.applyPalette(palette);
  }, [palette]);

  useEffect(() => {
    stageInstanceRef.current?.setAtmosphereEnabled(atmosphereEnabled);
  }, [atmosphereEnabled]);

  useEffect(() => {
    stageInstanceRef.current?.setAnimationsEnabled(animationsEnabled);
  }, [animationsEnabled]);

  return (
    <>
      <div ref={bgContainerRef} className="three-stage" aria-hidden="true" />
      <div ref={fxContainerRef} className="three-stage-fx" aria-hidden="true" />
    </>
  );
}

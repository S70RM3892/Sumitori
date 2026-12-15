import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mountWater } from '../ink/water';
import { Home } from './Home';
import { Notebook } from './Notebook';
import { Roots } from './Roots';
import { Shingan } from './Shingan';
import { ShiritoriEntry } from './Shiritori';

/** 画面は URL の # で表す（端末の戻る操作で前の画面に戻れる） */
const here = () => location.hash.replace(/^#\/?/, '');

export function App() {
  const [path, setPath] = useState(here);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const off = mountWater(canvas.current!);
    setReady(true);
    return off;
  }, []);
  useEffect(() => {
    const on = () => {
      setPath(here());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const [name, arg] = path.split('/');
  return (
    <>
      <canvas id="water" ref={canvas} aria-hidden="true" />
      {!ready ? null : name === 'shiritori' ? (
        <ShiritoriEntry key={arg ?? ''} room={arg} />
      ) : name === 'shingan' ? (
        <Shingan />
      ) : name === 'roots' ? (
        <Roots />
      ) : name === 'notebook' ? (
        <Notebook />
      ) : (
        <Home />
      )}
    </>
  );
}

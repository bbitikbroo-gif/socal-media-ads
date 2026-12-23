import { useEffect, useRef } from 'react';

// Gradient backdrop always; Three.js particle field is lazy-loaded and skipped for reduced motion.
export default function Background({ off, theme }: { off: boolean; theme: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (off || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let stop = () => {}, dead = false;
    import('three').then((T) => {
      if (dead || !ref.current) return;
      let renderer: any;
      try { renderer = new T.WebGLRenderer({ canvas: ref.current, alpha: true, antialias: false }); } catch { return; }
      const scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, 1, 100);
      cam.position.z = 30;
      const pos = new Float32Array(900 * 3).map(() => (Math.random() - 0.5) * 70);
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const color = getComputedStyle(document.documentElement).getPropertyValue('--c').trim();
      const mat = new T.PointsMaterial({ color, size: 0.11, transparent: true, opacity: 0.6 });
      const pts = new T.Points(geo, mat);
      const knot = new T.Mesh(new T.IcosahedronGeometry(11, 1), new T.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.07 }));
      knot.position.set(16, -6, -6);
      scene.add(pts, knot);
      const size = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
      size(); addEventListener('resize', size);
      let raf = 0, last = 0;
      const tick = (t: number) => { raf = requestAnimationFrame(tick); if (t - last < 40 || document.hidden) return; last = t; pts.rotation.y = t * 0.00002; knot.rotation.x = t * 0.00006; knot.rotation.y = t * 0.00008; renderer.render(scene, cam); };
      raf = requestAnimationFrame(tick);
      stop = () => { cancelAnimationFrame(raf); removeEventListener('resize', size); geo.dispose(); mat.dispose(); renderer.clear(); renderer.dispose(); };
    });
    return () => { dead = true; stop(); };
  }, [off, theme]);
  return <><div className="backdrop" /><canvas ref={ref} className="particles" aria-hidden="true" style={{ display: off ? 'none' : undefined }} /></>;
}

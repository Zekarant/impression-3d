// Aperçu 3D interactif d'un fichier STL/3MF.
//
// Three.js (~150 ko gzip) est chargé en LAZY-LOAD : rien n'est importé tant que
// l'utilisateur n'a pas cliqué sur « Aperçu 3D ». Le fichier est recomposé depuis
// ses chunks Firestore (ou le base64 local), parsé, centré, puis rendu.
//
// `status` affiche l'étape en cours dans le cadre : utile pour diagnostiquer où
// ça coince sans ouvrir la console.

import { useEffect, useRef, useState } from 'react';
import { Box } from 'lucide-react';
import { loadRequestFile } from '../../lib/uploads';

export default function ModelViewer({ file }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');   // texte d'étape (chargement / analyse…)
  const [error, setError] = useState('');
  const mountRef = useRef(null);

  const isSTL = /\.stl$/i.test(file?.name || '');
  const is3MF = /\.3mf$/i.test(file?.name || '');
  const localFile = file instanceof Blob;
  const hasSource = localFile || Boolean(file?.fileId || file?.url || file?.data);
  const canPreview = Boolean(hasSource && (isSTL || is3MF));

  useEffect(() => {
    if (!open || !canPreview) return;

    let renderer, controls, frameId;
    let disposed = false;
    const setStep = (s) => { if (!disposed) setStatus(s); };

    /* eslint-disable react-hooks/set-state-in-effect */
    setError('');
    setStatus('Chargement de la librairie 3D…');
    /* eslint-enable react-hooks/set-state-in-effect */

    (async () => {
      try {
        const THREE = await import('three');
        const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');

        setStep('Récupération du fichier…');
        let buffer;
        if (localFile) {
          buffer = await file.arrayBuffer();
        } else {
          const dataUrl = await loadRequestFile(file);
          if (!dataUrl) throw new Error('fichier introuvable (aucun contenu)');
          const res = await fetch(dataUrl, { credentials: 'omit', redirect: 'error' });
          if (!res.ok) throw new Error('fichier indisponible');
          buffer = await res.arrayBuffer();
        }
        if (disposed) return;

        setStep('Analyse du modèle…');
        let object;
        if (isSTL) {
          const { STLLoader } = await import('three/addons/loaders/STLLoader.js');
          const geometry = new STLLoader().parse(buffer);
          geometry.computeVertexNormals();
          const material = new THREE.MeshStandardMaterial({
            color: 0x7c3aed, metalness: 0.1, roughness: 0.65, side: THREE.DoubleSide,
          });
          object = new THREE.Mesh(geometry, material);
        } else {
          const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js');
          object = new ThreeMFLoader().parse(buffer);
        }
        if (disposed) return;

        // Mesure du modèle (sphère englobante) pour cadrer la caméra à coup sûr,
        // quelle que soit l'échelle du fichier.
        const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
        const radius = sphere.radius > 0 ? sphere.radius : 1;
        object.position.sub(sphere.center); // recentre à l'origine

        const mount = mountRef.current;
        if (!mount) throw new Error('conteneur d’aperçu absent');
        const width = mount.clientWidth || mount.offsetWidth || 320;
        const height = 280;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf4f4f5);
        scene.add(object);
        scene.add(new THREE.AmbientLight(0xffffff, 0.8));
        const key = new THREE.DirectionalLight(0xffffff, 0.9);
        key.position.set(1, 1.5, 1);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xffffff, 0.4);
        fill.position.set(-1, -0.5, -1);
        scene.add(fill);

        const fov = 45;
        const dist = (radius / Math.sin((fov / 2) * (Math.PI / 180))) * 1.3;
        const camera = new THREE.PerspectiveCamera(fov, width / height, dist / 1000, dist * 1000);
        camera.position.set(dist * 0.7, dist * 0.5, dist);

        renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(width, height);
        mount.appendChild(renderer.domElement);

        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.target.set(0, 0, 0);
        controls.update();

        const animate = () => {
          frameId = requestAnimationFrame(animate);
          controls.update();
          renderer.render(scene, camera);
        };
        animate();
        setStep(''); // succès : on masque le texte d'étape
      } catch (e) {
        console.error('[ModelViewer] échec de l’aperçu 3D:', e);
        if (!disposed) {
          setError(`Aperçu indisponible : ${e?.message || e}`);
          setStatus('');
        }
      }
    })();

    return () => {
      disposed = true;
      if (frameId) cancelAnimationFrame(frameId);
      if (controls) controls.dispose();
      if (renderer) {
        renderer.dispose();
        renderer.domElement?.parentNode?.removeChild(renderer.domElement);
      }
    };
  }, [open, file, isSTL, is3MF, canPreview, localFile]);

  if (!canPreview) return null;

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="text-sm font-medium text-violet-700 hover:text-violet-900 inline-flex items-center gap-1.5"
      >
        <Box className="w-3.5 h-3.5" aria-hidden="true" /> {open ? "Masquer l'aperçu 3D" : 'Aperçu 3D'}
      </button>
      {open && (
        <div className="mt-2 rounded-lg overflow-hidden border border-zinc-200 relative bg-zinc-100" style={{ height: 280 }}>
          <div ref={mountRef} className="w-full h-full" />
          {status && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-zinc-500 pointer-events-none">
              {status}
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-rose-600 p-4 text-center">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect } from 'react';
import ExploreMap from '../components/explore/ExploreMap.jsx';

/**
 * Standalone full-screen map. Opened in a new tab from every "Open map"
 * link, so it renders without the site navbar and footer.
 */
export default function MapPage() {
  useEffect(() => {
    const prev = document.title;
    document.title = 'Peta · SEAIR';
    return () => {
      document.title = prev;
    };
  }, []);

  return (
    <main id="main" className="mappage">
      <h1 className="visually-hidden">Peta udara &amp; laut Teluk Jakarta</h1>
      <ExploreMap />
    </main>
  );
}

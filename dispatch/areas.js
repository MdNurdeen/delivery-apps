/* The rest of Canada has no outlines yet: each postal area there is a round button on its middle point
   (../shared/ca-fsa.json, [fsa, lat, lng]), which works the same way. */
/* Service areas on a map: Nova Scotia postal areas (the first 3 characters of a
   postal code). Tap an area to serve it, tap again to stop. Or pick a distance
   to turn on every area whose centre is inside it.
   Outlines: ../shared/ns-fsa.geojson, made from the Statistics Canada boundary
   file (Open Government Licence - Canada) by tools/build-fsa.py. Each feature
   has properties { fsa, lat, lng } (lat/lng = a point inside the area).
   Storage is unchanged: the list of served FSAs (service_areas). */
(function (global) {
  "use strict";
  const STYLE = "https://tiles.openfreemap.org/styles/positron";
  let shapes = null, shapesTried = false, dots = [];

  async function loadShapes() {
    if (shapesTried) return shapes;
    shapesTried = true;
    try {
      const r = await fetch("../shared/ns-fsa.geojson", { cache: "force-cache" });
      if (r.ok) shapes = await r.json();
    } catch (e) { shapes = null; }
    try { const r = await fetch("../shared/ca-fsa.json", { cache: "force-cache" }); if (r.ok) dots = await r.json(); } catch (e) { dots = []; }
    return shapes;
  }
  const km = (a, b, c, d) => {
    const R = 6371, t = Math.PI / 180, x = (c - a) * t, y = (d - b) * t;
    const h = Math.sin(x / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(y / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  function circle(lng, lat, r) {
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * 2 * Math.PI;
      pts.push([lng + (r / (111.32 * Math.cos(lat * Math.PI / 180))) * Math.cos(a), lat + (r / 110.57) * Math.sin(a)]);
    }
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts] }, properties: {} };
  }

  /* opts: { el, served: [fsa], editable, onChange(list) }
     Returns { set(list), destroy(), radius(km), hasShapes } or null when the map cannot load. */
  async function mount(opts) {
    if (!global.DUI.canMap()) return null;
    const geo = await loadShapes();
    if (!geo) return null;
    let served = new Set(opts.served || []);
    const places = geo.features.map((f) => f.properties).concat(dots.map((d) => ({ fsa: d[0], lat: d[1], lng: d[2] })));
    const map = new maplibregl.Map({ container: opts.el, style: STYLE, center: [-63.6, 44.75], zoom: 9.2,
      attributionControl: { compact: true }, cooperativeGestures: !!opts.cooperative });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    if (global.ResizeObserver) new ResizeObserver(() => { if (opts.el.isConnected) map.resize(); }).observe(opts.el);
    map.once("load", () => map.resize());
    const paint = () => {
      if (!map.getLayer("fsa-fill")) return;
      const list = ["literal", [...served]];
      map.setPaintProperty("fsa-fill", "fill-color", ["case", ["in", ["get", "fsa"], list], (getComputedStyle(document.documentElement).getPropertyValue("--amber").trim() || "#f4a51c"), "#ffffff"]);
      map.setPaintProperty("fsa-fill", "fill-opacity", ["case", ["in", ["get", "fsa"], list], 0.45, 0.01]);
      map.setPaintProperty("dot", "circle-color", ["case", ["in", ["get", "fsa"], list], (getComputedStyle(document.documentElement).getPropertyValue("--amber").trim() || "#f4a51c"), "#ffffff"]);
    };
    map.on("load", () => {
      map.addSource("fsa", { type: "geojson", data: geo });
      map.addSource("ring", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "fsa-fill", type: "fill", source: "fsa", paint: { "fill-color": "#ffffff", "fill-opacity": 0.01 } });
      map.addLayer({ id: "fsa-line", type: "line", source: "fsa", paint: { "line-color": "#5b6576", "line-width": 0.8, "line-opacity": 0.6 } });
      map.addLayer({ id: "fsa-label", type: "symbol", source: "fsa", minzoom: 9.5,
        layout: { "text-field": ["get", "fsa"], "text-size": 13, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#1c1510", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } });
      map.addSource("dots", { type: "geojson", data: { type: "FeatureCollection", features: dots.map((d) => ({ type: "Feature", geometry: { type: "Point", coordinates: [d[2], d[1]] }, properties: { fsa: d[0] } })) } });
      map.addLayer({ id: "dot", type: "circle", source: "dots", minzoom: 7, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 5, 10, 17, 13, 24], "circle-color": "#ffffff", "circle-stroke-color": "#5b6576", "circle-stroke-width": 1.2 } });
      map.addLayer({ id: "dot-label", type: "symbol", source: "dots", minzoom: 9.5, layout: { "text-field": ["get", "fsa"], "text-size": 12, "text-font": ["Noto Sans Regular"], "text-allow-overlap": true }, paint: { "text-color": "#1c1510" } });
      map.addLayer({ id: "ring", type: "line", source: "ring", paint: { "line-color": "#1c1510", "line-width": 2, "line-dasharray": [2, 2] } });
      paint();
      if (served.size) {
        const b = new maplibregl.LngLatBounds();
        places.forEach((p) => { if (served.has(p.fsa)) b.extend([p.lng, p.lat]); });
        if (!b.isEmpty()) map.fitBounds(b, { padding: 60, maxZoom: 12, duration: 0 });
      }
    });
    if (opts.editable) {
      ["fsa-fill", "dot"].forEach((layer) => map.on("click", layer, (e) => {
        const f = e.features && e.features[0]; if (!f) return;
        const k = f.properties.fsa;
        served.has(k) ? served.delete(k) : served.add(k);
        paint(); opts.onChange && opts.onChange([...served].sort());
      }));
      map.on("mouseenter", "fsa-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "fsa-fill", () => { map.getCanvas().style.cursor = ""; });
    }
    return {
      hasShapes: true,
      set(list) { served = new Set(list); paint(); },
      /* Turn on every area whose centre is within r km of the middle of the map. */
      radius(r) {
        const c = map.getCenter(); let added = 0;
        places.forEach((p) => {
          if (!served.has(p.fsa) && km(c.lat, c.lng, p.lat, p.lng) <= r) { served.add(p.fsa); added++; }
        });
        map.getSource("ring").setData({ type: "FeatureCollection", features: [circle(c.lng, c.lat, r)] });
        paint(); opts.onChange && opts.onChange([...served].sort());
        return added;
      },
      /* Go to a postal area, for a company that is not in Nova Scotia. */
      go(fsa) { const p = places.find((x) => x.fsa === fsa) || places.find((x) => x.fsa.startsWith(fsa)); if (p) map.jumpTo({ center: [p.lng, p.lat], zoom: fsa.length > 2 ? 11 : 9 }); return !!p; },
      destroy() { map.remove(); },
    };
  }
  global.DeliveryAreas = { mount, loadShapes };
})(window);

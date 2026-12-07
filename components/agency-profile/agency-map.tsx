"use client";

import { useEffect, useRef } from "react";
import type { AgencyBranch } from "@/lib/agency-detail";

const LEAFLET_CSS =
  "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS =
  "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type CircleMarker = {
  addTo: (m: unknown) => CircleMarker;
  bindPopup: (c: string) => CircleMarker;
};

type LeafletApi = {
  map: (el: HTMLElement) => { setView: (c: [number, number], z: number) => unknown };
  tileLayer: (url: string, opts: unknown) => { addTo: (m: unknown) => unknown };
  circleMarker: (latlng: [number, number], opts: unknown) => CircleMarker;
};

declare global {
  interface Window {
    L?: LeafletApi;
  }
}

/**
 * Client map with a marker per branch, using Leaflet + OpenStreetMap (no API
 * key). Leaflet's JS/CSS are loaded from the jsDelivr CDN that the app's CSP
 * already allow-lists.
 */
export function AgencyMap({ branches }: { branches: AgencyBranch[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current || !ref.current) return;
    const markers = branches.filter(
      (branch) => branch.latitude !== null && branch.longitude !== null,
    );
    if (markers.length === 0) return;

    function render() {
      const L = window.L;
      if (!L || !ref.current) return;
      initialized.current = true;
      const map = L.map(ref.current).setView(
        [markers[0].latitude as number, markers[0].longitude as number],
        14,
      );
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      for (const branch of markers) {
        const lat = branch.latitude as number;
        const lng = branch.longitude as number;
        const html = `<strong>${escapeHtml(branch.name)}</strong><br/>${escapeHtml(
          branch.address,
        )}<br/><a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" target="_blank" rel="noopener nofollow">Directions</a>`;
        L.circleMarker([lat, lng], {
          radius: 9,
          color: "#18794e",
          fillColor: "#18794e",
          fillOpacity: 0.9,
        })
          .addTo(map)
          .bindPopup(html);
      }
    }

    if (window.L) {
      render();
      return;
    }

    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = LEAFLET_CSS;
    document.head.appendChild(style);

    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = render;
    document.head.appendChild(script);
  }, [branches]);

  return (
    <div
      id="agency-map"
      ref={ref}
      className="h-[360px] w-full rounded-md border"
      aria-label="Map of agency offices"
    />
  );
}
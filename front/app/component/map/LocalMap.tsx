'use client'

import Map, { AttributionControl, Layer, Popup, Source, MapRef } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Feature,
  FeatureCollection,
  Geometry,
  GeoJsonProperties,
  LineString
} from 'geojson';
import { useClickedPlace } from '@/app/lib/zustand/useClickedPlace';
import { useRouteProgress } from '@/app/lib/hooks/useRouteProgress';
import { usePlaceList } from '@/app/lib/zustand/usePlaceList';
import { useTheme } from 'next-themes';

const DEFAULT_CENTER = {
  longitude: 10.313611,
  latitude: 47.715833,
};

function toFiniteNumber(value: string | number | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function collapseAttributionControl(map: MapRef | null) {
  const container = map?.getContainer();
  const attribution = container?.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show');

  if (!(attribution instanceof HTMLDetailsElement)) return;

  attribution.classList.remove('maplibregl-compact-show');
  attribution.removeAttribute('open');
}

export default function LocalMap({
  setLoading,
  setPlaceLength
}: {
  setLoading: (loading: number | null) => void;
  setPlaceLength: (placeLength: number | null) => void;
}) {
  const places = usePlaceList(s => s.places);
  const { resolvedTheme } = useTheme();

  const firstPlaceLongitude = toFiniteNumber(places?.[0]?.lng);
  const firstPlaceLatitude = toFiniteNumber(places?.[0]?.lat);

  const initialCenter = {
    longitude: firstPlaceLongitude ?? DEFAULT_CENTER.longitude,
    latitude: firstPlaceLatitude ?? DEFAULT_CENTER.latitude,
    zoom: 16
  };

  // 호버, 클릭 관련
  const [viewState, setViewState] = useState(initialCenter);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Places가 채워지면 map 이동
  useEffect(() => {
    if (places.length > 0) {
      const first = places[0];
      const longitude = toFiniteNumber(first.lng);
      const latitude = toFiniteNumber(first.lat);

      if (longitude === null || latitude === null) return;

      setViewState({
        longitude,
        latitude,
        zoom: 16
      });
    }
    setPlaceLength(places.length);
  }, [places, setPlaceLength]);

  const clickedId = useClickedPlace(state => state.id);
  const setClickedId = useClickedPlace(state => state.setId);
  const mapRef = useRef<MapRef>(null);
  const [zoomLevel, setZoomLevel] = useState<number>();
  // console.log(clickedId);

  useEffect(() => {
    if (!clickedId || !mapRef.current) return;

    const clickedCoord = placeData.find(p => p.properties.id === clickedId)?.geometry.coordinates ?? [DEFAULT_CENTER.longitude, DEFAULT_CENTER.latitude];
    if (!clickedCoord) return;

    mapRef.current.flyTo({
      center: clickedCoord as [number, number],
      zoom: 16,
      duration: 1000, // ms
      essential: true
    });
  }, [clickedId]);

  // 마커 데이터 만들기
  const placeData = useMemo(() => {
    if (!places) return [];
    return places.flatMap((place, i) => {
      const longitude = toFiniteNumber(place.lng);
      const latitude = toFiniteNumber(place.lat);

      if (longitude === null || latitude === null) {
        return [];
      }

      return [{
        type: 'Feature',
        geometry: {
          type: "Point",
          coordinates: [longitude, latitude]
        },
        properties: {
          i: i+1,
          id: place.blockId,
          placeId: place.placeId,
          name: place.name,
        }
      }];
    });
  }, [places]);
  
  const geojson = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: placeData as Feature<Geometry, GeoJsonProperties>[]
  }), [placeData]);

  // 동선 데이터 만들기
  const [routeData, setRouteData] = useState<Feature<LineString, GeoJsonProperties>[]>([]);
  
  function getDistanceInKm([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]) {
    const R = 6371; 
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) *
        Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);

    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  
  function drawCurvedLine(
    start: [number, number],
    end: [number, number]
  ): Feature<LineString, GeoJsonProperties> {
    const [y1, x1] = start;
    const [y2, x2] = end;

    // 거리 계산
    const distance = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);

    // 곡률 결정: 거리가 길수록 더 휘게
    const curvature = Math.min(5, distance * 0.5);

    // control point (중간 지점 위로 올림)
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2 + curvature;

    const steps = 30;
    const curve: [number, number][] = [];

    for (let t = 0; t <= 1; t += 1 / steps) {
      const x =
        (1 - t) * (1 - t) * x1 +
        2 * (1 - t) * t * cx +
        t * t * x2;

      const y =
        (1 - t) * (1 - t) * y1 +
        2 * (1 - t) * t * cy +
        t * t * y2;

      curve.push([x, y]);
    }

    return {
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: curve
      },
      properties: {}
    };
  }

  async function fetchRoute(
    start: [number, number],
    end: [number, number],
    driving?: boolean
  ):Promise<Feature<LineString, GeoJsonProperties>> {
    const profile = driving ? 'driving' : 'foot'
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/${profile}/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson`
    );
    const data = await res.json();
    console.log('fetched route', data);

    const line = data.routes[0].geometry; // LineString

    return {
      type: "Feature",
      geometry: line,
      properties: {}
    }
  }


  useEffect(() => {
    if (!places || placeData.length < 2) {
      setRouteData([]);
      return;
    }
    let isMounted = true;

    async function loadRoutes() {
      const result: Feature<LineString, GeoJsonProperties>[] = [];

      for (let i = 0; i < placeData.length - 1; i++) {
        const [lng1, lat1] = placeData[i].geometry.coordinates;
        const [lng2, lat2] = placeData[i + 1].geometry.coordinates;

        const start: [number, number] = [lat1, lng1];
        const end: [number, number] = [lat2, lng2];

        const dist = getDistanceInKm(start, end);
        console.log(
          "START", start,
          "END", end,
          "DIST", dist
        );

        if (dist === 0) {
          result.push(drawCurvedLine(start, end));
        } else if (dist > 500) {
          console.log('fly', dist)
          result.push(drawCurvedLine(start, end));
        } else if (dist < 2) {
          console.log('foot', dist)
          const route = await fetchRoute(start, end, false);
          result.push(route);
        } else {
          const route = await fetchRoute(start, end);
          result.push(route);
        }
        setLoading(i);
      }
      if (isMounted) {
        setRouteData(result);
        setLoading(null);
      }
    }

    loadRoutes();
    return () => { isMounted = false; };
  }, [places]);

  const routeGeojson = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: routeData,
  }), [routeData]);

  // 진행도
  const placeIds = useMemo(() => places?.map(p => p.blockId) ?? [], [places]);
  const stablePlaceIds = useMemo(() => placeIds ?? [''], [placeIds]);
  const stableRouteData = useMemo(() => routeData, [routeData]);
  const { currentIndex, progressPoint, progressLine } = useRouteProgress(stablePlaceIds, stableRouteData);
  const mapStyle = resolvedTheme === 'dark'
    ? 'https://api.maptiler.com/maps/streets-v2-dark/style.json?key=5WUNujbtty6Dt1NUzT6r'
    : 'https://api.maptiler.com/maps/019aafb1-6648-769c-889b-369294610c89/style.json?key=5WUNujbtty6Dt1NUzT6r';

  useEffect(() => {
    const start = places[currentIndex-1];
    const end = places[currentIndex];

    const [lat1, lng1] = start ? [toFiniteNumber(start.lat), toFiniteNumber(start.lng)] : [null, null];
    const [lat2, lng2] = end ? [toFiniteNumber(end.lat), toFiniteNumber(end.lng)] : [null, null];
    
    if (lat1 === null || lng1 === null || lat2 === null || lng2 === null) {
      setZoomLevel(14);
    } else {
      // 대략적인 거리 계산 (유클리드)
      const distance = Math.sqrt((lng2 - lng1) ** 2 + (lat2 - lat1) ** 2);
      // console.log(
      //   '현재위치', places[currentIndex-1]?.name, lat1, lng1,
      //   '다음위치', places[currentIndex]?.name, lat2, lng2,
      //   distance
      // )
  
      // 거리 기준 zoom 설정
      const minZoom = 6; // 작을수록 멀리서 봄
      const maxZoom = 15; // 클수록 가까이서 봄
      const maxDistance = 10; // 적절히 조정 필요 (deg 단위)
      const zoom = Math.max(minZoom, Math.min(maxZoom, maxZoom - (distance / maxDistance) * (maxZoom - minZoom)));
      setZoomLevel(zoom);
    }
  }, [currentIndex, places]);

  useEffect(() => {
    // console.log(zoomLevel)
    if (!progressPoint || !mapRef.current) return;

    const map = mapRef.current;

    if (!clickedId) {
      map.easeTo({
        center: progressPoint,
        duration: 0,
        zoom: zoomLevel,
      });
    }
  }, [progressPoint]);

  return (
    <Map
      ref={mapRef}
      {...viewState}
      attributionControl={false}
      interactiveLayerIds={['marker']}
      onMouseMove={(e) => {
        const feature = e.features?.[0];
        if (feature) setHoveredId(feature.properties.id);
        else setHoveredId(null);
      }}
      onClick={(e) => {
        const feature = e.features?.[0];
        if (feature) setClickedId(feature.properties.id)
      }}
      onLoad={() => {
        window.requestAnimationFrame(() => collapseAttributionControl(mapRef.current));
      }}
      onMove={(e) => setViewState(e.viewState)}
      style={{ width: '100%', height: '100%' }}
      mapStyle={mapStyle}
    >
      <Source id='marker-layer' type='geojson' data={geojson}>
        {/* 마커 레이어 */}
        <Layer
          id='marker'
          type='circle'
          source='marker'
          paint={{
            'circle-radius': 11,
            'circle-color': '#00EB95',
            'circle-opacity': [
              'case',
              ["==", ['get', 'id'], hoveredId],
              0.5,
              1
            ],
            'circle-opacity-transition': { duration: 300 },
          }}
        />

        {/* 마커 위 인덱스 레이어 */}
        <Layer
          id='marker-labels'
          type='symbol'
          source='marker'
          layout={{
            'text-field': ['get', 'i'],
            'text-size': 10,
            'text-offset': [0, 0],
          }}
          paint={{
            'text-color': '#009B71'
          }}
        />
      </Source>
      {routeGeojson.features.length !== 0 &&
        <Source id='route' type='geojson' data={routeGeojson}>
          {/* 동선 레이어 */}
          <Layer
            id='route-line'
            type='line'
            source='route'
            paint={{
              "line-width": 5,
              "line-color": "#B5B5B5"
            }}
          />
        </Source>
      }

      {progressLine && (
        <Source id="progress" type="geojson" data={progressLine}>
          <Layer
            id="progress-line"
            type="line"
            paint={{
              "line-width": 5,
              "line-color": "#00C37A"
            }}
          />
        </Source>
      )}

      {hoveredId && toFiniteNumber(places.find(p => p.blockId === hoveredId)?.lng) !== null && toFiniteNumber(places.find(p => p.blockId === hoveredId)?.lat) !== null && (
        <Popup
          longitude={toFiniteNumber(places.find(p => p.blockId === hoveredId)?.lng)!}
          latitude={toFiniteNumber(places.find(p => p.blockId === hoveredId)?.lat)!}
          closeButton={false}
          closeOnClick={false}
          anchor="bottom"
          offset={20}
        >
          <div className="text-[var(--tag-ink)]">클릭하여 이 노트에서 {places.find(p => p.blockId === hoveredId)?.name}이(가) 언급된 위치로 이동</div>
        </Popup>
      )}
      <AttributionControl compact />
    </Map>
  )
}

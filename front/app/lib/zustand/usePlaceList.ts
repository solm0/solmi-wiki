import { create } from 'zustand'
import { Place } from '@/app/lib/type'

export type PlaceOccurrence = Place & { blockId: string; placeId: string };

interface PlaceListStore {
  places: PlaceOccurrence[];
  setPlaces: (list: PlaceOccurrence[]) => void;
  clearPlaces: () => void;
}

export const usePlaceList = create<PlaceListStore>((set) => ({
  places: [],
  setPlaces: (list) => set({ places: list }),
  clearPlaces: () => set({ places: [] }),
}));

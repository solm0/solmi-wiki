'use client'

import { create } from 'zustand';

type State = {
  toggles: Record<string, boolean>;
  setToggle: (key: string, value: boolean) => void;
};

export const useToggleStore = create<State>((set) => ({
  toggles: {
    noteInspector: true,
    toolBox: false,
  },

  setToggle: (key, value) => {
    set((state) => ({
      toggles: {
        ...state.toggles,
        [key]: value,
      },
    }));
  },
}));

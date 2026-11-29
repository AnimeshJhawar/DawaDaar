import { useSyncExternalStore } from 'react';
import { getOwner, onOwnerChange } from '../data/profile';

export const useOwner = () => useSyncExternalStore(onOwnerChange, getOwner, getOwner);

import { useSyncExternalStore } from 'react';
import { getOwner, getRole, onOwnerChange } from '../data/profile';

export const useOwner = () => useSyncExternalStore(onOwnerChange, getOwner, getOwner);
export const useRole = () => useSyncExternalStore(onOwnerChange, getRole, getRole);

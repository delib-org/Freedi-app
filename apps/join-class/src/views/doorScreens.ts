/**
 * The two doors, `/` and `/login`, as one chunk with one stylesheet: a visitor of
 * either is one tap from the other, and a student who scans the QR fetches neither.
 * Reached only through `doorRoutes.ts`.
 */
import '@/styles/doors/index.scss';

export { FrontDoor } from '@/views/FrontDoor';
export { Login } from '@/views/Login';

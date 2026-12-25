import {EARTH_RADIUS_KM as R} from '../core/constants.js';

// Proxy geometry encloses the analytic fields; proxy radii are not physical surfaces.
export const CLOUD_ALTITUDE_KM = 14;
export const ATMO_ALTITUDE_KM = 100;
export const AURORA_SHELL_KM = 335;
export const CLOUD_PROXY_RADIUS_KM = (R + CLOUD_ALTITUDE_KM) * 1.005;
export const ATMO_PROXY_RADIUS_KM = (R + ATMO_ALTITUDE_KM) * 1.015;
export const GROUND_PROXY_RADIUS_KM = R * 1.015;
export const EARTH_DEPTH_SHELLS = Object.freeze([R, R + CLOUD_ALTITUDE_KM, CLOUD_PROXY_RADIUS_KM, GROUND_PROXY_RADIUS_KM, ATMO_PROXY_RADIUS_KM, R + AURORA_SHELL_KM]);

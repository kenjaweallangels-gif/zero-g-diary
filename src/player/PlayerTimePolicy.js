/** Existing local-body integrator budget. Higher rates need a separate inertial
 * coast/event propagator; freezing a moving EVA body in the station frame is
 * not such a propagator. Keep the whole clock inside the supported active rate. */
export const PLAYER_MAX_RATE=10;
export function playerMaximumTimeRate(app){
 return app?.mode==='play'&&app.player?.active&&app.player.state?.mode==='eva'?PLAYER_MAX_RATE:Infinity;
}

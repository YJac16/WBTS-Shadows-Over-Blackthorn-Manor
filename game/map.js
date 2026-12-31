/**
 * Manor floor plan used by the quick-travel map.
 * Presentation only: which rooms exist and how they connect comes from the game (scenes.js);
 * this file just decides where each room is drawn on the plan.
 */
import { rooms } from './scenes.js';

/** Grid cells (col, row, span) for the plan. Rows: upstairs, corridor, ground floor, grounds. */
export const MAP_LAYOUT = {
    eleanorRoom: { col: 1, row: 1, colSpan: 1, floor: 'Upstairs' },
    medicalRoom: { col: 2, row: 1, colSpan: 1, floor: 'Upstairs' },
    marcusRoom:  { col: 3, row: 1, colSpan: 1, floor: 'Upstairs' },
    corridor:    { col: 1, row: 2, colSpan: 3, floor: 'Upstairs' },
    study:       { col: 1, row: 3, colSpan: 1, floor: 'Ground floor' },
    grandHall:   { col: 2, row: 3, colSpan: 1, floor: 'Ground floor' },
    kitchen:     { col: 3, row: 3, colSpan: 1, floor: 'Ground floor' },
    servants:    { col: 4, row: 3, colSpan: 1, floor: 'Ground floor' },
    garden:      { col: 2, row: 4, colSpan: 1, floor: 'Grounds' },
    gardenShed:  { col: 3, row: 4, colSpan: 1, floor: 'Grounds' }
};

export const MAP_ROOM_ORDER = Object.keys(MAP_LAYOUT);

/** Examinable objects in a room: { total, done } for the "searched" tally on the plan. */
export function roomSearchTally(roomId, examined) {
    const objs = (rooms[roomId]?.actions || []).filter((a) => a.object);
    const done = objs.filter((a) => examined.has(a.object)).length;
    return { total: objs.length, done };
}

/**
 * State of each room on the plan.
 * @param {{currentLocation:string, visitedRooms:Set<string>, examinedObjects:Set<string>}} state
 * @returns {Array<{id:string,name:string,col:number,row:number,colSpan:number,status:'here'|'visited'|'unknown',tally:{total:number,done:number}}>}
 */
export function buildMapModel(state) {
    return MAP_ROOM_ORDER.map((id) => {
        const layout = MAP_LAYOUT[id];
        const status = id === state.currentLocation ? 'here' : state.visitedRooms.has(id) ? 'visited' : 'unknown';
        return {
            id,
            name: rooms[id]?.name || id,
            col: layout.col,
            row: layout.row,
            colSpan: layout.colSpan,
            status,
            tally: roomSearchTally(id, state.examinedObjects)
        };
    });
}

import {PilotFacetedSectorMaterial} from './PilotFacetedSectorMaterial.js';
import {PilotSignedFrameMaterial} from './PilotSignedFrameMaterial.js';

/** Annular sector with physical radial cut faces in a proper signed-axis frame. */
export class PilotFramedSectorMaterial extends PilotSignedFrameMaterial{
 constructor(options){super(options,PilotFacetedSectorMaterial,'registered-signed-frame-sector-material');}
}

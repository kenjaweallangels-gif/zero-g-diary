import {PilotFacetedMaterial} from './PilotFacetedMaterial.js';
import {PilotSignedFrameMaterial} from './PilotSignedFrameMaterial.js';

/** Complete annular profile in a translated proper signed-axis frame. */
export class PilotFramedFacetedMaterial extends PilotSignedFrameMaterial{
 constructor(options){super(options,PilotFacetedMaterial,'registered-signed-frame-faceted-material');}
}

// Explicit per-lab review. "look" in the original engine means no deep
// simulation rebuild, not necessarily a purely cosmetic parameter.
// Keep physical units, measurement definitions, data ranges and solver
// precision outside this declaration. Stage-mode buttons stay on the stage.
export const renderingRoles=Object.freeze({
 'SRKit/twins':{show:'overlay',flashes:'overlay'},
 'SRKit/lens':{behind:'background'},
 'GRKit/orbits':{newton:'comparison',place:'orientation'},
 'GRKit/merger':{near:'camera',wide:'camera',tilt:'camera',ride:'camera',turn:'camera',pitch:'audio',check:'comparison'},
 'QMKit/spdc':{paint:'colour',zoom:'camera',detail:'render-quality'},
 'QMKit/quantum-fluid':{large:'plot',views:'plot',show:'colour',colours:'colour',curves:'overlay',span:'axis'},
 'QMKit/universe':{colours:'colour'},
 'QMKit/standard-model':{equation:'overlay',colours:'colour'}
});
export const roleEntries=(kit,name,demo)=>Object.entries(renderingRoles[kit+'/'+name]??{}).filter(([k])=>Object.hasOwn(demo.params,k)&&k!==demo.modes);
export const explicitlyKept={
 'GRKit/orbits':{hole:'Physical mass sets dimensional times and lengths.'},
 'GRKit/merger':{rounds:'Physical waveform interval.',steps:'Ray-integration accuracy.',detail:'Ray precision and numerical backend.',distance:'Source distance sets observed waveform strain.'},
 'QMKit/standard-model':{struck:'Selects which constituent is probed; not merely an appearance choice.',diagrams:'Changes the amplitude terms included in the calculated result.',soft:'Infrared regulator, not render quality.',speed:'Physical particle speed.',axial:'Physical axial coupling.'},
 'QMKit/universe':{top:'Changes range of theory judgement and reported crossings.',charges:'Normalization convention changes numerical coupling representation.'},
 'QMKit/spdc':{profile:'Physical model of nonlinear crystal strength.',repetition:'Physical pulse rate.',exposure:'Photon-count observation mode.'},
 'QMKit/quantum-fluid':{spectrum:'Definition of the spectrum changes calculated observable.',average:'Averaging interval changes estimated spectrum.',evenly:'Averaging interval changes estimated vortex count.'},
 'SRKit/lens':{show:'Selects the physical propagation model, not just rendering.',off:'Relative source position changes lens alignment.'}
};

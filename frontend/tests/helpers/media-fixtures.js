import {vi} from 'vitest';
export class TestMediaStream {
  constructor(tracks=[]){this.tracks=Array.isArray(tracks)?[...tracks]:[];}
  getTracks(){return this.tracks;} getVideoTracks(){return this.tracks.filter(track=>track.kind==='video');}getAudioTracks(){return this.tracks.filter(track=>track.kind==='audio');}addTrack(track){this.tracks.push(track);} removeTrack(track){this.tracks=this.tracks.filter(item=>item!==track);}
}
export const makeStream=()=>new TestMediaStream(['video','audio'].map(kind=>({kind,enabled:true,stop:vi.fn(),getSettings:()=>({width:640,height:480}),applyConstraints:vi.fn().mockResolvedValue()})));
export class TestPeerConnection {
  static instances=[];
  signalingState='stable';connectionState='connected';iceConnectionState='connected';remoteDescription=null;localDescription=null;senders=[];
  constructor(config){this.config=config;TestPeerConnection.instances.push(this);}
  addTrack(track){const sender={track,getParameters:()=>({encodings:[]}),setParameters:vi.fn().mockResolvedValue(),replaceTrack:vi.fn().mockResolvedValue()};this.senders.push(sender);return sender;}
  getSenders(){return this.senders;} getReceivers(){return [{playoutDelayHint:1}];}getTransceivers(){return [];}
  createOffer=vi.fn().mockResolvedValue({type:'offer',sdp:'m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=fmtp:111 useinbandfec=1'});
  createAnswer=vi.fn().mockResolvedValue({type:'answer',sdp:'answer-sdp'});
  setLocalDescription=vi.fn(async description=>{this.localDescription=description;});
  setRemoteDescription=vi.fn(async description=>{this.remoteDescription=description;});
  addIceCandidate=vi.fn().mockResolvedValue();close=vi.fn(()=>{this.signalingState='closed';});
}
export function installMediaFixtures(){
  TestPeerConnection.instances=[];const stream=makeStream();const gum=vi.fn().mockResolvedValue(stream);
  vi.stubGlobal('MediaStream',TestMediaStream);vi.stubGlobal('RTCPeerConnection',TestPeerConnection);vi.stubGlobal('RTCSessionDescription',class{constructor(value){Object.assign(this,value);}});vi.stubGlobal('RTCIceCandidate',class{constructor(value){Object.assign(this,value);}});
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:gum,enumerateDevices:vi.fn().mockResolvedValue([])}});
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
  const context={createLinearGradient:()=>({addColorStop:vi.fn()})};for(const method of ['fillRect','beginPath','arc','fill','fillText','save','restore','drawImage','translate','rotate'])context[method]=vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(context);HTMLCanvasElement.prototype.captureStream=vi.fn(()=>makeStream());
  return {stream,gum,context};
}

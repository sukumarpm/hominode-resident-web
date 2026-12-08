import {beforeEach,expect,it,vi} from 'vitest';
import {makeSession} from './fixtures';
import {createResidentVehicle,changeResidentVehicle,associationGuidance} from '../residentVehicles';
const m=vi.hoisted(()=>({upload:vi.fn(),set:vi.fn(),add:vi.fn(),get:vi.fn(),query:vi.fn(),authority:vi.fn(),update:vi.fn(),remove:vi.fn(),run:vi.fn()}));
vi.mock('../vehiclePhoto',()=>({uploadVehiclePhoto:m.upload}));
vi.mock('../actions',()=>({currentAuthority:m.authority}));
vi.mock('../firebase',()=>({firebase:()=>({db:{}})}));
vi.mock('firebase/firestore',()=>({collection:(_db:unknown,n:string)=>n,doc:(_db:unknown,n?:string,id?:string)=>n ? n+'/'+id : {id:'new-vehicle'},query:(...a:unknown[])=>a,where:(...a:unknown[])=>a,serverTimestamp:()=> 'server-time',addDoc:m.add,setDoc:m.set,getDocFromServer:m.get,getDocsFromServer:m.query,runTransaction:(_db:unknown,work:unknown)=>m.run(work)}));
let vehicle:Record<string,unknown>,associated:boolean;
const draft={name:'Family Car',type:'Car',plateNumber:'ABC 1234',color:'Silver'};
beforeEach(()=>{vi.clearAllMocks();associated=false;vehicle={...draft,userId:'resident-1',communityId:'community-1'};m.authority.mockImplementation(async s=>s);m.get.mockImplementation(async()=>({exists:()=>true,data:()=>vehicle}));m.query.mockImplementation(async()=>({docs:associated?[{data:()=>({vehicleId:'v1',allocationStatus:'assigned'})}]:[]}));m.run.mockImplementation(async work=>work({get:m.get,update:m.update,delete:m.remove}));m.add.mockResolvedValue({id:'new-vehicle'});});
it('adds Mobile-compatible vehicle fields with canonical identity for the parking dropdown',async()=>{await createResidentVehicle(makeSession(),{...draft,name:'  ',color:' '});expect(m.add).toHaveBeenCalledWith('vehicles',expect.objectContaining({userId:'resident-1',communityId:'community-1',flatId:'unit-1',buildingId:'tower-1',name:'Vehicle',type:'Car',plateNumber:'ABC 1234',color:'N/A'}));});
it('validates required Mobile fields before writing',async()=>{await expect(createResidentVehicle(makeSession(),{...draft,type:' '})).rejects.toThrow('Vehicle type');await expect(createResidentVehicle(makeSession(),{...draft,plateNumber:''})).rejects.toThrow('Vehicle number');expect(m.add).not.toHaveBeenCalled();});
it('edits an owned unassociated vehicle and keeps legacy aliases consistent',async()=>{vehicle={...vehicle,vehicleType:'Car',vehicleNumber:'ABC 1234'};await changeResidentVehicle(makeSession(),'v1',{...draft,type:'Bike',plateNumber:'NEW 123'});expect(m.update).toHaveBeenCalledWith('vehicles/v1',expect.objectContaining({type:'Bike',vehicleType:'Bike',plateNumber:'NEW 123',vehicleNumber:'NEW 123'}));});
it('deletes an owned unassociated vehicle',async()=>{await changeResidentVehicle(makeSession(),'v1',null);expect(m.remove).toHaveBeenCalledWith('vehicles/v1');});
it.each([{userId:'household-other'},{communityId:'foreign'}])('rejects non-owner or foreign management %j',async extra=>{vehicle={...vehicle,...extra};await expect(changeResidentVehicle(makeSession(),'v1',null)).rejects.toThrow('Only the vehicle owner');expect(m.remove).not.toHaveBeenCalled();expect(m.update).not.toHaveBeenCalled();});
it('blocks associated deletion and restricted edits while allowing cosmetic changes',async()=>{associated=true;await expect(changeResidentVehicle(makeSession(),'v1',null)).rejects.toThrow(associationGuidance);await expect(changeResidentVehicle(makeSession(),'v1',{...draft,type:'Bike'})).rejects.toThrow(associationGuidance);await expect(changeResidentVehicle(makeSession(),'v1',{...draft,plateNumber:'NEW'})).rejects.toThrow(associationGuidance);await changeResidentVehicle(makeSession(),'v1',{...draft,color:'Blue'});expect(m.update).toHaveBeenCalledWith('vehicles/v1',{name:'Family Car',color:'Blue',updatedAt:'server-time'});expect(m.remove).not.toHaveBeenCalled();});
it('surfaces final rule denials when association changes concurrently',async()=>{m.run.mockRejectedValue({code:'permission-denied'});await expect(changeResidentVehicle(makeSession(),'v1',null)).rejects.toThrow(associationGuidance);});
it('rejects revoked authority before mutations',async()=>{m.authority.mockRejectedValue(Error('Access revoked'));await expect(createResidentVehicle(makeSession(),draft)).rejects.toThrow('Access revoked');expect(m.add).not.toHaveBeenCalled();});

it('creates with a verified server reference only after upload succeeds',async()=>{
  m.upload.mockResolvedValue('hominode-image:ready');
  const photo = new File(['png'],'car.png',{type:'image/png'});
  await createResidentVehicle(makeSession(),draft,undefined,photo);
  expect(m.upload).toHaveBeenCalledWith(expect.anything(),'new-vehicle',photo,undefined);
  expect(m.set).toHaveBeenCalledWith({id:'new-vehicle'},expect.objectContaining({photoUrl:'hominode-image:ready'}));
  expect(m.add).not.toHaveBeenCalled();
});
it('does not register when photo upload fails',async()=>{
  m.upload.mockRejectedValue(Error('Upload failed'));
  await expect(createResidentVehicle(makeSession(),draft,undefined,new File(['png'],'car.png',{type:'image/png'}))).rejects.toThrow('Upload failed');
  expect(m.set).not.toHaveBeenCalled(); expect(m.add).not.toHaveBeenCalled();
});
it('preserves an existing photo when editing without replacement',async()=>{
  vehicle.photoUrl='hominode-image:existing';
  await changeResidentVehicle(makeSession(),'v1',draft);
  expect(m.update.mock.calls[0][1]).not.toHaveProperty('photoUrl');
  expect(m.upload).not.toHaveBeenCalled();
});
it('replaces a photo while retaining existing management checks',async()=>{
  m.upload.mockResolvedValue('hominode-image:replacement');
  await changeResidentVehicle(makeSession(),'v1',draft,undefined,new File(['png'],'car.png',{type:'image/png'}));
  expect(m.update).toHaveBeenCalledWith('vehicles/v1',expect.objectContaining({photoUrl:'hominode-image:replacement'}));
});

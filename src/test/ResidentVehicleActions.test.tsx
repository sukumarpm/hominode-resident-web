import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {beforeEach,expect,it,vi} from 'vitest';
import {ResidentVehicleActions} from '../ResidentVehicleActions';
import {makeSession} from './fixtures';
const m=vi.hoisted(()=>({context:vi.fn(),create:vi.fn(),change:vi.fn()}));
vi.mock('../residentVehicles',async()=>({...await vi.importActual<typeof import('../residentVehicles')>('../residentVehicles'),vehicleManagementContext:m.context,createResidentVehicle:m.create,changeResidentVehicle:m.change}));
vi.mock('../firebase',()=>({firebase:()=>{throw Error('No live Firebase');}}));
const row={id:'v1',data:{name:'Family Car',type:'Car',plateNumber:'ABC 1234',color:'Silver',communityId:'community-1',userId:'resident-1'}};
beforeEach(()=>{vi.clearAllMocks();m.context.mockResolvedValue({row,associated:false});m.create.mockResolvedValue({id:'new'});m.change.mockResolvedValue(undefined);});
it('adds a vehicle and refreshes the existing list',async()=>{const saved=vi.fn();render(<MemoryRouter><ResidentVehicleActions session={makeSession()} onSaved={saved}/></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Add Vehicle'}));fireEvent.change(screen.getByLabelText('Vehicle type'),{target:{value:'Car'}});fireEvent.change(screen.getByLabelText('Vehicle number'),{target:{value:'NEW 123'}});fireEvent.click(screen.getByRole('button',{name:'Save Vehicle'}));await waitFor(()=>expect(saved).toHaveBeenCalledOnce());expect(m.create).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({type:'Car',plateNumber:'NEW 123'}),expect.anything());});
it('edits owned vehicle fields and refreshes the list',async()=>{const saved=vi.fn();render(<MemoryRouter><ResidentVehicleActions session={makeSession()} row={row} onSaved={saved}/></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Edit'}));const input=await screen.findByLabelText('Color');fireEvent.change(input,{target:{value:'Blue'}});fireEvent.click(screen.getByRole('button',{name:'Save Vehicle'}));await waitFor(()=>expect(saved).toHaveBeenCalledOnce());expect(m.change).toHaveBeenCalledWith(expect.anything(),'v1',expect.objectContaining({color:'Blue'}),expect.anything());});
it('confirms deletion before writing',async()=>{const saved=vi.fn();render(<MemoryRouter><ResidentVehicleActions session={makeSession()} row={row} onSaved={saved}/></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Delete'}));fireEvent.click(await screen.findByRole('button',{name:'Delete Vehicle'}));await waitFor(()=>expect(saved).toHaveBeenCalledOnce());expect(m.change).toHaveBeenCalledWith(expect.anything(),'v1',null,expect.anything());});
it('locks associated identity fields and blocks deletion with guidance',async()=>{m.context.mockResolvedValue({row,associated:true});render(<MemoryRouter><ResidentVehicleActions session={makeSession()} row={row} onSaved={vi.fn()}/></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Edit'}));expect(await screen.findByLabelText('Vehicle type')).toBeDisabled();expect(screen.getByLabelText('Vehicle number')).toBeDisabled();expect(screen.getByLabelText('Color')).not.toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Cancel'}));fireEvent.click(screen.getByRole('button',{name:'Delete'}));expect(await screen.findByRole('button',{name:'Delete Vehicle'})).toBeDisabled();expect(screen.getByRole('link',{name:'My Parking'})).toHaveAttribute('href','/green-valley/parking');expect(m.change).not.toHaveBeenCalled();});
it('hides all management actions for a household vehicle owned by someone else',()=>{render(<MemoryRouter><ResidentVehicleActions session={makeSession()} row={{...row,data:{...row.data,userId:'other'}}} onSaved={vi.fn()}/></MemoryRouter>);expect(screen.queryByRole('button')).not.toBeInTheDocument();});

it('passes an optional selected photo with the existing vehicle fields',async()=>{
  render(<MemoryRouter><ResidentVehicleActions session={makeSession()} onSaved={vi.fn()}/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button',{name:'Add Vehicle'}));
  fireEvent.change(screen.getByLabelText('Vehicle type'),{target:{value:'Car'}});
  fireEvent.change(screen.getByLabelText('Vehicle number'),{target:{value:'PHOTO123'}});
  const photo=new File(['png'],'car.png',{type:'image/png'});
  fireEvent.change(screen.getByLabelText('Attach photo (optional)'),{target:{files:[photo]}});
  fireEvent.click(screen.getByRole('button',{name:'Save Vehicle'}));
  await waitFor(()=>expect(m.create).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({plateNumber:'PHOTO123'}),expect.anything(),photo));
});
it('allows retry after a failed photo save',async()=>{
  m.create.mockRejectedValueOnce(Error('Upload failed'));
  render(<MemoryRouter><ResidentVehicleActions session={makeSession()} onSaved={vi.fn()}/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button',{name:'Add Vehicle'}));
  fireEvent.change(screen.getByLabelText('Vehicle type'),{target:{value:'Car'}});
  fireEvent.change(screen.getByLabelText('Vehicle number'),{target:{value:'RETRY123'}});
  fireEvent.click(screen.getByRole('button',{name:'Save Vehicle'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed');
  expect(screen.getByRole('button',{name:'Save Vehicle'})).not.toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Save Vehicle'}));
  await waitFor(()=>expect(m.create).toHaveBeenCalledTimes(2));
});

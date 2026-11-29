const axios = require('axios');
const qs = require('querystring');

async function send(payload){
  try{ const res=await axios.post('http://localhost:5000/api/bookings',payload,{validateStatus:null}); return res; }
  catch(e){ return e.response; }
}

function makePayload(){
  return {
    customerName:'Test User',
    email:'test@example.com',
    phone:'+911234567890',
    organisation:'Test Org',
    location:'Test City',
    services: [
      {serviceId:'', serviceSlug:'service-a', quantity:2},
      {serviceId:'', serviceSlug:'service-b', quantity:1}
    ],
    sampleType:'Blood',
    sampleDescription:'',
    quantity:1,
    additionalRequirements:'',
    website:'',
    emailConsent:true,
    whatsappConsent:false
  };
}

(async()=>{
  const payload=makePayload();
  // send two concurrent requests
  const [r1,r2]=await Promise.all([send(payload), send(payload)]);
  console.log('Req1',r1.status,r1.data);
  console.log('Req2',r2.status,r2.data);
})();

const P=require('../services/studentPortalService');
const A=require('../services/academicService');
const respondError=require('../utils/respondError');
const fs=require('fs');
const images=require('../utils/images');
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res,next);}catch(error){if(req.file)fs.promises.unlink(req.file.path).catch(()=>{});respondError(res,error,'Could not load your Student information.');}};
exports.overview=wrap(async(req,res)=>{
    const [student,courses,recent]=await Promise.all([P.profile(req),P.courses(req),P.history(req,{limit:'5'})]);
    res.json({success:true,student,courses,recent:recent.items});
});
exports.courses=wrap(async(req,res)=>res.json({success:true,items:await P.courses(req)}));
exports.course=wrap(async(req,res)=>res.json({success:true,item:await P.course(req,req.params.id)}));
exports.history=wrap(async(req,res)=>res.json({success:true,...await P.history(req,req.query)}));
exports.profile=wrap(async(req,res)=>res.json({success:true,student:await P.profile(req)}));
exports.preparePhoto=wrap(async(req,res,next)=>{await P.profile(req);next();});
exports.photo=wrap(async(req,res)=>{
    if(Object.keys(req.body||{}).length)A.fail(400,'Only a profilePhoto file is accepted. Academic identity and login email are managed by staff.');
    if(!req.file)A.fail(400,'Choose a JPEG, PNG, GIF or WebP profile photo.');
    const photo=await images.acceptUploadedFile(req.file);
    // Update only the photo; never save an embedding or any browser-supplied identity fields.
    const Student=require('../models/Student');
    const previous=await Student.findOneAndUpdate({_id:req.account.studentProfileId},{$set:{profilePhoto:photo,updatedAt:new Date()}},{new:false,runValidators:true}).select('profilePhoto');
    if(!previous)A.fail(403,'Your Student profile is unavailable. Contact an Administrator.');
    if(previous.profilePhoto&&previous.profilePhoto!==photo)await images.removeUpload(previous.profilePhoto);
    const updated=await Student.findById(req.account.studentProfileId).select('name studentId email class section profilePhoto');
    req.studentProfile=updated;res.json({success:true,student:await P.profile(req),message:'Profile photo updated. Your registered face is unchanged.'});
});
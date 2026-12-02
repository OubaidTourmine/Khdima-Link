import { unlink } from "node:fs/promises";
import { resolvePath, saveFile } from "../../utils/file-storage.js";
import { createCv , findCvsByCandidateId} from "./cv-repository.js";

export async function saveCv(
    candidateId: number,
    file: Express.Multer.File
) {
    const { filename, fullpath } = await resolvePath();

    await saveFile(fullpath, file.buffer);

    try {
        return await createCv({
            candidateId,
            filename: file.originalname,
            storageKey: filename,
            sizeBytes: file.size,
            isDefault: false
        });
    } catch (error) {
        try {
            await unlink(fullpath);
        } catch (cleanupError) {
            console.error("File cleanup failed:", cleanupError);
        }
        throw error;
    }
}

export async function geCvs(candidateId : number)
{
    try {
        const cvs =  (await findCvsByCandidateId(candidateId))
        return cvs.map(cv => ({
                id : cv.id ,
                filename : cv.filename,
                sizeBytes : cv.sizeBytes,
                isDefault : cv.isDefault,
            }))
        }   
    catch(error){
        throw error
    }
}
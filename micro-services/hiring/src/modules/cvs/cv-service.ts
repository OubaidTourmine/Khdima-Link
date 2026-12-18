import { unlink } from "node:fs/promises";
import { resolvePath, saveFile } from "../../utils/file-storage.js";
import { createCv , findCvsByCandidateUserId} from "./cv-repository.js";

export async function saveCv(
    candidateUserId: string,
    file: Express.Multer.File
) {
    const { filename, fullpath } = await resolvePath();

    await saveFile(fullpath, file.buffer);

    try {
        return await createCv({
            candidateUserId,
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

export async function getCvs(candidateUserId: string) {
    const cvs = await findCvsByCandidateUserId(candidateUserId);
    return cvs.map(({ id, filename, sizeBytes, isDefault }) => ({ id, filename, sizeBytes, isDefault }));
}

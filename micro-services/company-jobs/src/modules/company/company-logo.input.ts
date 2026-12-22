import { MembershipError } from "../memberships/membership-error.js";
import { CompanyInputError } from "./company.input.js";

export const companyLogoMediaTypes = ["image/png", "image/jpeg", "image/webp"];
export const companyLogoSizeLimit = 2 * 1024 * 1024;

const pngHeader = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const pngEnd = Buffer.from("0000000049454e44ae426082", "hex");

function matchesImageFormat(mediaType: string, content: Buffer) {
    switch (mediaType) {
        case "image/png":
            return content.length >= 45 && content.subarray(0, pngHeader.length).equals(pngHeader) &&
                content.subarray(-pngEnd.length).equals(pngEnd);
        case "image/jpeg":
            return content.length > 5 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff &&
                content.at(-2) === 0xff && content.at(-1) === 0xd9;
        case "image/webp":
            return content.length >= 20 && content.toString("latin1", 0, 4) === "RIFF" &&
                content.readUInt32LE(4) === content.length - 8 && content.toString("latin1", 8, 12) === "WEBP" &&
                ["VP8 ", "VP8L", "VP8X"].includes(content.toString("latin1", 12, 16));
        default:
            return false;
    }
}

export function parseCompanyLogo(contentType: string | undefined, body: unknown) {
    const mediaType = contentType?.split(";", 1)[0].trim().toLowerCase();
    if (!mediaType || !companyLogoMediaTypes.includes(mediaType)) {
        throw new MembershipError(415, "Company logo must use image/png, image/jpeg, or image/webp");
    }
    if (!Buffer.isBuffer(body) || body.length === 0) {
        throw new CompanyInputError("Company logo body is required");
    }
    if (!matchesImageFormat(mediaType, body)) {
        throw new MembershipError(415, "Company logo bytes do not match the declared image type");
    }
    return { mediaType, content: body };
}

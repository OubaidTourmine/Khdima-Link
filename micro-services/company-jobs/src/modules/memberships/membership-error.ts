export class MembershipError extends Error {
    constructor(public readonly status: number, message: string) {
        super(message);
        this.name = "MembershipError";
    }
}

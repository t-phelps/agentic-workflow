export interface Email {
    readonly id: string;
    readonly threadId?: string | undefined;
    readonly receivedAt?: Date | undefined;
    readonly from?: string | undefined;
    readonly subject?: string | undefined;
    readonly body?: string | undefined;
    readonly attachments?: string | undefined;
}

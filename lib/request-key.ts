export async function digest(parts: readonly (string | number)[]): Promise<string> {
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function requestId(userId: string, key: string) {
 return 'req-'+await digest([userId,key]);
}

export type AdminCreation = 'milestone' | 'reply';

export async function operationId(actor: string, action: AdminCreation | 'course' | 'lesson' | 'service', parent: string, key: string) {
 return action+'-'+await digest([actor,action,parent,key]);
}

import toast from 'react-hot-toast';

/**
 * Tells the operator how a new account's activation invitation was delivered.
 * When email is not configured the link is copied to the clipboard so it is not lost
 * when the form closes; the operator can always reissue it from the account page.
 */
export async function shareInvitation(invitation) {
    if (!invitation) return;
    if (invitation.emailed) {
        toast.success('Activation email sent to the account holder.');
        return;
    }
    if (!invitation.activationUrl) return;
    try {
        await navigator.clipboard.writeText(invitation.activationUrl);
        toast.success('Activation link copied. Share it privately with the account holder.', {
            duration: 8000
        });
    } catch {
        toast('Email is not configured. Reissue the invitation from Accounts to get the activation link.', {
            duration: 8000
        });
    }
}

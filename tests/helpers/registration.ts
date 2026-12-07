// Simulate delivery only; registration still validates and consumes the code.
export async function verifiedRegistration(username: string) {
  const { issueEmailCode } = await import('../../server/email-codes.js');
  const email = `${username.toLowerCase()}@example.test`;
  let code = '';
  const result = await issueEmailCode(
    async (message) => {
      code = message.code;
    },
    'register',
    email,
  );
  return { email, code, challengeId: result.challengeId };
}

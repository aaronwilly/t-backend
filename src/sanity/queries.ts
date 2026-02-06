import { client } from 'src/configs/sanity';

export async function getEmailTemplates(title?: string) {
  const emailTemplates = await client.fetch(
    `*[
        _type == "emailTemplates" && (title == $title)
    ]`,
    {
      title,
    },
  );
  return emailTemplates;
}

export async function getChatInstructions(title: string = 'Summary') {
  const ticketSummaryInfo = await client.fetch(
    `*[
        _type == "adminMetas" && (title == $title)
    ]`,
    {
      title,
    },
  );
  return ticketSummaryInfo;
}

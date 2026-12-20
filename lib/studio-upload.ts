import { formDetails, ingest, InputError, maxBytes } from "./ingest";
import { analyseUpload } from "./upload-suggestions";

const maxBody = maxBytes + 1024 * 1024; // Allow for multipart framing and the original prompt.
function rejectUpload(error: string, status: number) {
  return Response.json({ error }, { status });
}

// Called only after checking the owner session. Limit streamed requests as well as known lengths.
export async function receiveUpload(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data;/i.test(type))
    return rejectUpload("Choose an image to upload.", 415);
  const large = () => rejectUpload("Choose an image up to 15 MB.", 413);
  if (Number(request.headers.get("content-length")) > maxBody) return large();
  let size = 0;
  let form: FormData;
  try {
    const limited = request.body.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          size += chunk.byteLength;
          if (size > maxBody) throw new Error("Upload too large");
          controller.enqueue(chunk);
        },
      }),
    );
    form = await new Response(limited, { headers: { "content-type": type } }).formData();
  } catch {
    return size > maxBody ? large() : rejectUpload("Could not read the upload. Choose the file again.", 400);
  }
  const file = form.get("image");
  if (!(file instanceof File) || !file.size) return rejectUpload("Choose an image to upload.", 400);
  if (file.size > maxBytes) return large();
  const intent = form.get("intent");
  if (intent === "inspect") {
    try {
      return Response.json(
        await analyseUpload(Buffer.from(await file.arrayBuffer()), file.name, form.get("autoTag") === "true"),
      );
    } catch {
      return rejectUpload("Could not read suggestions. You can enter the details manually.", 422);
    }
  }
  if (intent !== "draft" && intent !== "publish") return rejectUpload("Choose Save draft or Publish.", 400);
  try {
    const fields = formDetails(form);
    const result = await ingest(Buffer.from(await file.arrayBuffer()), fields);
    if (result.duplicate)
      return rejectUpload("This file is already in Studio. Find the existing entry in your library.", 409);
    return Response.json({ saved: true }, { status: 201 });
  } catch (error) {
    return error instanceof InputError
      ? rejectUpload(error.message, 422)
      : rejectUpload("Could not save the image. Try again.", 500);
  }
}

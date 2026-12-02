import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCollection } from "../config/database.js";
import { TeamMemberDoc } from "../models/types.js";
import { sendSuccess, sendError } from "../utils/response.js";

const createTeamSchema = z.object({
  name: z.string().trim().min(1).max(120),
  role: z.string().trim().max(120).optional(),
  email: z.string().trim().email().or(z.literal("")).optional(),
  phone: z.string().trim().max(40).optional(),
  status: z.enum(["active", "on_site", "leave"]).optional(),
  assignedProjects: z.array(z.string()).optional(),
  assigned_projects: z.array(z.string()).optional(),
  avatarUrl: z.string().url().nullable().optional(),
});

const updateTeamSchema = createTeamSchema.partial();

function resolveQuery(id: string): any {
  return ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
}

export async function listTeam(req: Request, res: Response, next: NextFunction) {
  try {
    const col = await getCollection<TeamMemberDoc>("teamMembers");
    const items = await col.find({}).toArray();
    return sendSuccess(res, items.map((t) => ({ ...t, id: String(t._id) })));
  } catch (err) {
    next(err);
  }
}

export async function createTeamMember(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createTeamSchema.parse(req.body);
    const col = await getCollection<TeamMemberDoc>("teamMembers");
    const now = new Date();
    const doc: TeamMemberDoc = {
      name: parsed.name,
      role: parsed.role || "Interior Designer",
      email: parsed.email || "",
      phone: parsed.phone || "",
      status: parsed.status || "active",
      assignedProjects: parsed.assignedProjects || parsed.assigned_projects || [],
      avatarUrl: parsed.avatarUrl || null,
      createdAt: now,
      updatedAt: now,
    };
    const resDoc = await col.insertOne(doc as any);
    return sendSuccess(res, { ...doc, _id: resDoc.insertedId, id: String(resDoc.insertedId) }, "Team member added.", 201);
  } catch (err) {
    next(err);
  }
}

export async function updateTeamMember(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const parsed = updateTeamSchema.parse(req.body);
    const col = await getCollection<TeamMemberDoc>("teamMembers");
    const updates: Record<string, any> = { updatedAt: new Date() };
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.role !== undefined) updates.role = parsed.role;
    if (parsed.email !== undefined) updates.email = parsed.email;
    if (parsed.phone !== undefined) updates.phone = parsed.phone;
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.assignedProjects !== undefined || parsed.assigned_projects !== undefined) {
      updates.assignedProjects = parsed.assignedProjects || parsed.assigned_projects;
    }
    if (parsed.avatarUrl !== undefined) updates.avatarUrl = parsed.avatarUrl;
    delete updates.id;
    const resDoc = await col.findOneAndUpdate(resolveQuery(id), { $set: updates }, { returnDocument: "after" });
    return sendSuccess(res, resDoc, "Team member updated.");
  } catch (err) {
    next(err);
  }
}

export async function deleteTeamMember(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const col = await getCollection<TeamMemberDoc>("teamMembers");
    await col.deleteOne(resolveQuery(id));
    return sendSuccess(res, { deleted: true }, "Team member removed.");
  } catch (err) {
    next(err);
  }
}

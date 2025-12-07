import { IResolvers } from "@graphql-tools/utils";
import { getDb } from "../db/mongo";
import { ObjectId } from "mongodb";
import { createUser, validateUser, findUserById } from "../collections/users";
import { signToken } from "../auth";

const PROJECTS_COLLECTION = "projects";
const TASKS_COLLECTION = "tasks";
const USERS_COLLECTION = "users";

const esOwner = (project: any, user: any) =>
  project.owner?.toString() === user._id.toString();

const esMember = (project: any, user: any) =>
  (project.members || []).some(
    (m: any) => m.toString() === user._id.toString()
  );

export const resolvers: IResolvers = {
  Query: {
    myProjects: async (_, __, { user }) => {
      if (!user) {
        throw new Error("Por aquí no, Puri. Loguéate primero ");
      }
      const db = getDb();
      const userId = new ObjectId(user._id);

      return db.collection(PROJECTS_COLLECTION).find({
          $or: [{ owner: userId }, { members: userId }],
        })
        .toArray();
    },

    projectDetails: async (_, { projectId }: { projectId: string }, { user }) => {
      if (!user) {
        throw new Error("Necesitas estar autenticado, bribón.");
      }
      const db = getDb();
      const _id = new ObjectId(projectId);

      const project = await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id });

      if (!project) {
        throw new Error("Proyecto inexistente o inventado.");
      }

      if (!esOwner(project, user) && !esMember(project, user)) {
        throw new Error("No pintas nada en este proyecto ");
      }

      return project;
    },

    users: async (_, __, { user }) => {
      if (!user) {
        throw new Error("Solo usuarios logueados pueden ver la lista de usuarios.");
      }
      const db = getDb();
      return db.collection(USERS_COLLECTION).find().toArray();
    },
  },

  Mutation: {
    // --- AUTH ---
    register: async (
      _,
      { input }: { input: { username: string; email: string; password: string } }
    ) => {
      const userId = await createUser(
        input.username,
        input.email,
        input.password
      );
      const user = await findUserById(userId);
      const token = signToken(userId);

      return {
        token,
        user,
      };
    },

    login: async (
      _,
      { input }: { input: { email: string; password: string } }
    ) => {
      const user = await validateUser(input.email, input.password);
      if (!user) {
        throw new Error("Esos credenciales te los has inventao.");
      }
      const token = signToken(user._id.toString());
      return {
        token,
        user,
      };
    },

    // --- PROYECTOS ---
    createProject: async (
      _,
      {
        input,
      }: {
        input: {
          name: string;
          description?: string;
          startDate: string;
          endDate: string;
          members?: string[];
        };
      },
      { user }
    ) => {
      if (!user) {
        throw new Error("Necesitas estar logueado para crear proyectos.");
      }

      const db = getDb();
      const start = new Date(input.startDate);
      const end = new Date(input.endDate);

      if (end <= start) {
        throw new Error("endDate debe ser posterior a startDate.");
      }

      const ownerId = new ObjectId(user._id);
      const membersIds =
        (input.members || []).map((id) => new ObjectId(id)) || [];

      const result = await db.collection(PROJECTS_COLLECTION).insertOne({
        name: input.name,
        description: input.description,
        startDate: start,
        endDate: end,
        owner: ownerId,
        members: membersIds,
      });

      return {
        _id: result.insertedId,
        name: input.name,
        description: input.description,
        startDate: start,
        endDate: end,
        owner: ownerId,
        members: membersIds,
      };
    },

    updateProject: async (
      _,
      {
        id,
        input,
      }: {
        id: string;
        input: {
          name?: string;
          description?: string;
          startDate?: string;
          endDate?: string;
          members?: string[];
        };
      },
      { user }
    ) => {
      if (!user) {
        throw new Error("Loguéate para editar proyectos.");
      }
      const db = getDb();
      const _id = new ObjectId(id);

      const project = await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id });
      if (!project) {
        throw new Error("Proyecto no encontrado.");
      }
      if (!esOwner(project, user)) {
        throw new Error("Solo el owner puede editar el proyecto.");
      }

      const updateFields: any = {};
      if (input.name !== undefined) updateFields.name = input.name;
      if (input.description !== undefined)
        updateFields.description = input.description;
      if (input.startDate !== undefined)
        updateFields.startDate = new Date(input.startDate);
      if (input.endDate !== undefined)
        updateFields.endDate = new Date(input.endDate);
      if (input.members !== undefined)
        updateFields.members = input.members.map((id) => new ObjectId(id));

      if (
        updateFields.startDate &&
        updateFields.endDate &&
        updateFields.endDate <= updateFields.startDate
      ) {
        throw new Error("endDate debe ser posterior a startDate.");
      }

      await db.collection(PROJECTS_COLLECTION).updateOne(
        { _id },
        { $set: updateFields }
      );

      return await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id });
    },

    addMember: async (
      _,
      { projectId, userId }: { projectId: string; userId: string },
      { user }
    ) => {
      if (!user) {
        throw new Error("Loguéate para añadir miembros.");
      }
      const db = getDb();
      const _id = new ObjectId(projectId);

      const project = await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id });
      if (!project) {
        throw new Error("Proyecto no encontrado.");
      }
      if (!esOwner(project, user)) {
        throw new Error("Solo el owner puede invitar a gente.");
      }

      await db.collection(PROJECTS_COLLECTION).updateOne(
        { _id },
        { $addToSet: { members: new ObjectId(userId) } }
      );

      return await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id });
    },

    // --- TAREAS ---
    createTask: async (
      _,
      {
        projectId,
        input,
      }: {
        projectId: string;
        input: {
          title: string;
          assignedTo?: string;
          status?: "PENDING" | "IN_PROGRESS" | "COMPLETED";
          priority: "LOW" | "MEDIUM" | "HIGH";
          dueDate?: string;
        };
      },
      { user }
    ) => {
      if (!user) {
        throw new Error("Loguéate para crear tareas.");
      }
      const db = getDb();
      const projId = new ObjectId(projectId);

      const project = await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id: projId });

      if (!project) {
        throw new Error("Proyecto no encontrado.");
      }

      if (!esOwner(project, user) && !esMember(project, user)) {
        throw new Error("No puedes crear tareas en proyectos ajenos.");
      }

      const assignedUserId = input.assignedTo
        ? new ObjectId(input.assignedTo)
        : null;

      const dueDate = input.dueDate ? new Date(input.dueDate) : null;

      const result = await db.collection(TASKS_COLLECTION).insertOne({
        title: input.title,
        projectId: projId,
        assignedTo: assignedUserId,
        status: input.status || "PENDING",
        priority: input.priority,
        dueDate,
      });

      return {
        _id: result.insertedId,
        title: input.title,
        projectId: projId,
        assignedTo: assignedUserId,
        status: input.status || "PENDING",
        priority: input.priority,
        dueDate,
      };
    },

    updateTaskStatus: async (
      _,
      {
        taskId,
        status,
      }: { taskId: string; status: "PENDING" | "IN_PROGRESS" | "COMPLETED" },
      { user }
    ) => {
      if (!user) {
        throw new Error("Loguéate para actualizar tareas.");
      }
      const db = getDb();
      const _id = new ObjectId(taskId);

      const task = await db.collection(TASKS_COLLECTION).findOne({ _id });
      if (!task) {
        throw new Error("Tarea no encontrada.");
      }

      const project = await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id: task.projectId });

      if (!project) {
        throw new Error("Proyecto asociado a la tarea no encontrado.");
      }

      if (!esOwner(project, user) && !esMember(project, user)) {
        throw new Error("No puedes tocar tareas de proyectos ajenos.");
      }

      await db.collection(TASKS_COLLECTION).updateOne(
        { _id },
        { $set: { status } }
      );

      return await db.collection(TASKS_COLLECTION).findOne({ _id });
    },

    deleteProject: async (
      _,
      { id }: { id: string },
      { user }
    ) => {
      if (!user) {
        throw new Error("Loguéate para borrar proyectos.");
      }
      const db = getDb();
      const _id = new ObjectId(id);

      const project = await db
        .collection(PROJECTS_COLLECTION)
        .findOne({ _id });
      if (!project) {
        throw new Error("Proyecto no encontrado.");
      }

      if (!esOwner(project, user)) {
        throw new Error("Solo el owner puede borrar el proyecto.");
      }

      // Borrado en cascada
      await db.collection(TASKS_COLLECTION).deleteMany({
        projectId: _id,
      });
      await db.collection(PROJECTS_COLLECTION).deleteOne({ _id });

      return true;
    },
  },

  // --- RESOLVERS DE CAMPOS ANIDADOS ---
  Project: {
    owner: async (parent) => {
      const db = getDb();
      return db
        .collection(USERS_COLLECTION)
        .findOne({ _id: new ObjectId(parent.owner) });
    },
    members: async (parent) => {
      const db = getDb();
      const membersIds = (parent.members || []).map(
        (id: any) => new ObjectId(id)
      );
      if (membersIds.length === 0) return [];
      return db
        .collection(USERS_COLLECTION)
        .find({ _id: { $in: membersIds } })
        .toArray();
    },
    tasks: async (parent) => {
      const db = getDb();
      return db
        .collection(TASKS_COLLECTION)
        .find({ projectId: new ObjectId(parent._id) })
        .toArray();
    },
  },

  Task: {
    assignedTo: async (parent) => {
      if (!parent.assignedTo) return null;
      const db = getDb();
      return db
        .collection(USERS_COLLECTION)
        .findOne({ _id: new ObjectId(parent.assignedTo) });
    },
  },
};

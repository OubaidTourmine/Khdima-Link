/**
 * KhdimaLink Company & Jobs — development seed data.
 *
 * Creates three demo companies and 18 jobs with descriptions, skills,
 * and requirements. Safe to rerun: matching jobs are updated, not duplicated.
 *
 * Run from micro-services/company-jobs/: npm run seed
 */

import { prisma } from "../src/lib/prisma.js";
import { WorkMode, JobStatus } from "../src/generated/prisma/enums.js";

const descriptions: Record<string, string> = {
    "Backend Developer": `
We are looking for a Backend Developer to help design and maintain reliable services for our web applications. You will work closely with frontend engineers and product teammates to turn requirements into secure, well-documented APIs.

Responsibilities:
- Develop and maintain REST APIs with Node.js, Express, and TypeScript.
- Model data and write efficient queries in PostgreSQL.
- Implement authentication, authorization, validation, and error handling.
- Review code, investigate bugs, and write automated tests.
`.trim(),

    "Frontend Developer": `
Join our frontend team to build fast, accessible interfaces for users on desktop and mobile. You will translate designs into reusable components and integrate them with backend APIs.

Responsibilities:
- Build responsive pages and components using React and TypeScript.
- Integrate REST endpoints and handle loading and error states.
- Improve accessibility, performance, and usability.
- Collaborate with designers and backend developers.
`.trim(),

    "Full Stack Developer": `
We are seeking a Full Stack Developer who enjoys building complete product features, from user-facing screens to database-backed services. You will help deliver maintainable software across the stack.

Responsibilities:
- Implement interfaces with React and TypeScript.
- Design and develop backend endpoints with Node.js and Express.
- Create and evolve PostgreSQL schemas.
- Test features end to end and participate in code reviews.
`.trim(),

    "DevOps Engineer": `
Help our team deliver software reliably by improving build pipelines, deployment automation, and infrastructure observability. This role works with developers to make releases safer and easier to troubleshoot.

Responsibilities:
- Build and maintain CI/CD pipelines.
- Containerize services using Docker and Docker Compose.
- Monitor logs, metrics, and application health.
- Improve deployment documentation and incident response.
`.trim(),

    "QA Engineer": `
We are looking for a QA Engineer to help ensure that new features work as expected and remain stable as the product evolves. You will collaborate with engineers to find issues early.

Responsibilities:
- Design test cases from product requirements.
- Test web interfaces and REST APIs.
- Report reproducible bugs with clear steps and evidence.
- Help automate regression and integration tests.
`.trim(),

    "Node.js Developer": `
Join our backend team to develop Node.js services that power customer-facing web products. You will focus on API quality, reliability, and maintainable asynchronous code.

Responsibilities:
- Build REST endpoints using Node.js, Express, and TypeScript.
- Work with PostgreSQL and database migrations.
- Add request validation, authorization, and structured error handling.
- Write tests and document API behavior.
`.trim(),

    "Cloud Engineer": `
We are seeking a Cloud Engineer to support reliable deployments and scalable infrastructure for our services. You'll work on practical improvements to availability, security, and developer experience.

Responsibilities:
- Configure and maintain cloud application environments.
- Automate provisioning and deployment tasks.
- Monitor service performance and investigate incidents.
- Review access permissions and infrastructure configurations.
`.trim(),

    "Software Engineer": `
We are hiring a Software Engineer to contribute to the design and implementation of reliable software features. You'll solve technical problems with teammates and help improve existing systems.

Responsibilities:
- Develop, test, and maintain application features.
- Debug production issues and improve code quality.
- Participate in design discussions and code reviews.
- Write clear technical documentation.
`.trim(),

    "Data Engineer": `
Join our data team to build dependable pipelines that transform raw data into useful datasets for reporting and analysis. You will focus on data quality and maintainable workflows.

Responsibilities:
- Build and maintain ETL/ELT workflows.
- Write SQL transformations and optimize queries.
- Validate incoming datasets and monitor pipeline failures.
- Document data sources and processing logic.
`.trim(),

    "Mobile Developer": `
We are looking for a Mobile Developer to create smooth and reliable mobile experiences. You will implement features, integrate backend APIs, and test applications across devices.

Responsibilities:
- Build mobile screens and reusable components.
- Integrate REST APIs and manage client-side state.
- Fix bugs and improve application responsiveness.
- Test releases and collaborate with designers and backend developers.
`.trim()
};

const jobQualifications: Record<string, { skills: string[]; requirements: string[] }> = {
    "Backend Developer": {
        skills: ["Node.js", "Express", "TypeScript", "PostgreSQL", "REST APIs", "Git"],
        requirements: [
            "Good JavaScript and TypeScript fundamentals",
            "Understanding of HTTP, REST APIs, SQL, and database design",
            "Experience with authentication, validation, and error handling",
            "Ability to explain technical decisions and collaborate with a team"
        ]
    },
    "Frontend Developer": {
        skills: ["HTML", "CSS", "JavaScript", "TypeScript", "React", "Git"],
        requirements: [
            "Solid understanding of HTML, CSS, and JavaScript",
            "Experience building responsive interfaces with React",
            "Ability to integrate APIs and manage frontend state",
            "Familiarity with accessibility and browser developer tools"
        ]
    },
    "Full Stack Developer": {
        skills: ["React", "TypeScript", "Node.js", "Express", "PostgreSQL", "REST APIs"],
        requirements: [
            "Working knowledge of JavaScript, TypeScript, and HTTP",
            "Experience with a modern frontend framework and backend APIs",
            "Understanding of SQL databases and schema design",
            "Familiarity with Git, testing, and code reviews"
        ]
    },
    "DevOps Engineer": {
        skills: ["Linux", "Docker", "Docker Compose", "Git", "CI/CD", "Monitoring"],
        requirements: [
            "Comfortable working with Linux and the command line",
            "Understanding of containers, networking, and version control",
            "Familiarity with CI/CD pipelines and deployment automation",
            "Interest in infrastructure monitoring and incident response"
        ]
    },
    "QA Engineer": {
        skills: ["Manual Testing", "API Testing", "Postman", "Test Cases", "Bug Reporting", "Git"],
        requirements: [
            "Understanding of software testing methods and test case design",
            "Experience testing web interfaces or REST APIs",
            "Ability to document clear, reproducible bugs",
            "Attention to detail and strong written communication"
        ]
    },
    "Node.js Developer": {
        skills: ["JavaScript", "Node.js", "Express", "TypeScript", "PostgreSQL", "REST APIs"],
        requirements: [
            "Strong JavaScript fundamentals, including promises and async/await",
            "Experience building HTTP APIs with Node.js and Express",
            "Familiarity with SQL, Git, and database migrations",
            "Understanding of authorization, validation, and error handling"
        ]
    },
    "Cloud Engineer": {
        skills: ["AWS", "Azure", "Google Cloud", "Linux", "Docker", "Networking"],
        requirements: [
            "Basic understanding of at least one major cloud provider",
            "Experience with Linux, Docker, and networking fundamentals",
            "Familiarity with scripting and infrastructure automation",
            "Interest in cloud security, monitoring, and reliability"
        ]
    },
    "Software Engineer": {
        skills: ["Programming", "Algorithms", "Data Structures", "SQL", "REST APIs", "Git"],
        requirements: [
            "Good understanding of programming and problem-solving fundamentals",
            "Knowledge of algorithms and data structures",
            "Familiarity with relational databases, APIs, and Git",
            "Ability to learn new technologies and collaborate effectively"
        ]
    },
    "Data Engineer": {
        skills: ["Python", "SQL", "ETL", "ELT", "Data Pipelines", "Data Quality"],
        requirements: [
            "Working knowledge of Python and SQL",
            "Understanding of relational databases and data pipelines",
            "Ability to validate datasets and troubleshoot pipeline issues",
            "Interest in data quality, automation, and maintainable workflows"
        ]
    },
    "Mobile Developer": {
        skills: ["React Native", "Flutter", "JavaScript", "TypeScript", "Dart", "REST APIs"],
        requirements: [
            "Familiarity with React Native or Flutter",
            "Knowledge of JavaScript/TypeScript or Dart",
            "Experience integrating HTTP APIs into mobile applications",
            "Understanding of Git and mobile debugging tools"
        ]
    }
};

const job = (
    title: string,
    location: string,
    workMode: WorkMode,
    status: JobStatus
) => ({
    title,
    description: descriptions[title] ?? `Join our team as a ${title}.`,
    skills: jobQualifications[title]?.skills ?? [],
    requirements: jobQualifications[title]?.requirements ?? [],
    location,
    workMode,
    status
});

const companies = [
    {
        name: "Atlas Dev Demo",
        jobs: [
            job("Backend Developer", "Casablanca", WorkMode.REMOTE, JobStatus.PUBLISHED),
            job("Frontend Developer", "Casablanca", WorkMode.ONSITE, JobStatus.PUBLISHED),
            job("Full Stack Developer", "Rabat", WorkMode.HYBRID, JobStatus.PUBLISHED),
            job("DevOps Engineer", "Marrakech", WorkMode.REMOTE, JobStatus.PUBLISHED),
            job("Backend Developer", "Casablanca", WorkMode.HYBRID, JobStatus.DRAFT),
            job("QA Engineer", "Casablanca", WorkMode.ONSITE, JobStatus.CLOSED)
        ]
    },
    {
        name: "Maghreb Cloud Demo",
        jobs: [
            job("Backend Developer", "Casablanca", WorkMode.REMOTE, JobStatus.PUBLISHED),
            job("Node.js Developer", "Rabat", WorkMode.HYBRID, JobStatus.PUBLISHED),
            job("Cloud Engineer", "Casablanca", WorkMode.HYBRID, JobStatus.PUBLISHED),
            job("Software Engineer", "Tanger", WorkMode.ONSITE, JobStatus.PUBLISHED),
            job("Data Engineer", "Rabat", WorkMode.REMOTE, JobStatus.DRAFT),
            job("Backend Developer", "Rabat", WorkMode.ONSITE, JobStatus.CLOSED)
        ]
    },
    {
        name: "Sahara Digital Demo",
        jobs: [
            job("Backend Developer", "Casablanca", WorkMode.HYBRID, JobStatus.PUBLISHED),
            job("Frontend Developer", "Marrakech", WorkMode.REMOTE, JobStatus.PUBLISHED),
            job("QA Engineer", "Rabat", WorkMode.HYBRID, JobStatus.PUBLISHED),
            job("Full Stack Developer", "Casablanca", WorkMode.ONSITE, JobStatus.PUBLISHED),
            job("DevOps Engineer", "Fes", WorkMode.REMOTE, JobStatus.DRAFT),
            job("Mobile Developer", "Agadir", WorkMode.HYBRID, JobStatus.CLOSED)
        ]
    }
];

async function main() {
    for (const companyData of companies) {
        let company = await prisma.company.findFirst({
            where: { name: companyData.name }
        });

        if (!company) {
            company = await prisma.company.create({
                data: { name: companyData.name }
            });
        }

        let created = 0;
        let updated = 0;

        for (const jobData of companyData.jobs) {
            const existingJob = await prisma.job.findFirst({
                where: {
                    companyId: company.id,
                    title: jobData.title,
                    location: jobData.location,
                    workMode: jobData.workMode,
                    status: jobData.status
                }
            });

            if (existingJob) {
                await prisma.job.update({
                    where: { id: existingJob.id },
                    data: {
                        description: jobData.description,
                        skills: jobData.skills,
                        requirements: jobData.requirements
                    }
                });
                updated++;
            } else {
                await prisma.job.create({
                    data: {
                        ...jobData,
                        companyId: company.id
                    }
                });
                created++;
            }
        }

        console.log(`${companyData.name}: ${created} jobs created, ${updated} existing jobs updated`);
    }   
}

main()
    .catch((error) => {
        console.error(error);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
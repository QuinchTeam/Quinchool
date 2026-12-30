from unittest import TestCase

from app.lib.jobs_scraper.technologies import _catalog, extract_skills


class TechnologiesTest(TestCase):
    def test_each_name_and_alias_identifies_a_single_technology(self):
        for name, aliases in _catalog.items():
            for term in [name, *aliases]:
                with self.subTest(term=term):
                    self.assertEqual(extract_skills(term), [name])

    def test_technical_context_distinguishes_lowercase_names_from_verbs(self):
        self.assertEqual(
            extract_skills(
                "Build using react and node.js with express. Experience in go programming. "
                "We react to changes and go live in less than a week. See careers.example.ai."
            ),
            ["React", "Node.js", "Express", "Go"],
        )

    def test_prose_and_general_skills_do_not_add_technology_badges(self):
        self.assertEqual(
            extract_skills(
                "R&D, go-to-market, go the extra mile and react to customer feedback. "
                "Spark innovation, express interest and work less than 40 hours.\n"
                "Skills: teamwork, quick learner, flexible, React, CustomDB, AWS\n"
                "Contact java@team.ai or visit https://example.org/python"
            ),
            ["React", "AWS", "CustomDB"],
        )

    def test_lowercase_stack_and_versions(self):
        self.assertEqual(
            extract_skills(
                "Skills: node.js, react, express, go, gRPC, redis, rest\n"
                "Python3, Java17, C++17, HTML5, CSS3, Amazon Web Services"
            ),
            [
                "Node.js",
                "React",
                "Express",
                "Go",
                "gRPC",
                "Redis",
                "REST",
                "Python",
                "Java",
                "C++",
                "HTML",
                "CSS",
                "AWS",
            ],
        )

    def test_aliases_and_longer_names_count_once(self):
        self.assertEqual(
            extract_skills(
                "ReactJS, React.js, React, React Native, Node JS, Next.js, NestJS, "
                "TS, TypeScript, JS, PostgreSQL, Postgres, C++, C#, .NET Core, dotnet."
            ),
            [
                "React",
                "React Native",
                "Node.js",
                "Next.js",
                "NestJS",
                "TypeScript",
                "JavaScript",
                "PostgreSQL",
                "C++",
                "C#",
                ".NET",
            ],
        )

    def test_technical_phrases_and_custom_tags(self):
        self.assertEqual(
            extract_skills(
                "Spring Boot, K8s, Kubernetes, GitHub Actions, CI/CD, Mongo DB, "
                "SQL Server, Redis, AWS and Azure DevOps.\n"
                "Tech stack: CustomDB | customdb | ReactJS | Python 3"
            ),
            [
                "Spring Boot",
                "Kubernetes",
                "GitHub Actions",
                "CI/CD",
                "MongoDB",
                "SQL Server",
                "Redis",
                "AWS",
                "Azure DevOps",
                "React",
                "Python",
                "CustomDB",
            ],
        )

    def test_similar_words_and_urls_are_not_extra_skills(self):
        self.assertEqual(
            extract_skills(
                "JavaScript, NoSQL, Next.js, MySQL, Django REST Framework. "
                "We go the extra mile and express ideas. See https://example.net/java"
            ),
            ["JavaScript", "NoSQL", "Next.js", "MySQL", "Django REST Framework"],
        )
